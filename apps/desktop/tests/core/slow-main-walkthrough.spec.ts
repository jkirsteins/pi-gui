import { expect, test, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  clearSlowMainIpc,
  clickSession,
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCalls,
  readMainIpcReplies,
  waitForMainIpcReplies,
  waitForMainIpcCalls,
  slowMainIpc,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { isTitleRequest } from "../helpers/stop-work-rig";

const SLOW = { channels: "all", delayMs: 2000 } as const;

async function settle(harness: DesktopHarness, channel: string): Promise<void> {
  await expect
    .poll(
      async () =>
        (await readMainIpcCalls(harness, channel)) - (await readMainIpcReplies(harness, channel)),
    )
    .toBe(0);
}

// Runs `step`, waits for its reaction, and proves main had not answered the step's channel yet.
// Answers to earlier steps arrive 2 seconds late, so they are let in first.
async function beforeMainAnswers(
  harness: DesktopHarness,
  channel: string,
  step: () => Promise<void>,
  reaction: () => Promise<void>,
): Promise<void> {
  await settle(harness, channel);
  const before = await readMainIpcReplies(harness, channel);
  const callsBefore = await readMainIpcCalls(harness, channel);
  await step();
  await reaction();
  await waitForMainIpcCalls(harness, channel, callsBefore + 1);
  expect(await readMainIpcReplies(harness, channel)).toBe(before);
}

// The title shows before main answers the switch; then main's answer and an idle composer are awaited.
async function switchTo(
  window: Page,
  harness: DesktopHarness,
  name: string,
  afterAnswer?: () => Promise<void>,
): Promise<void> {
  await settle(harness, desktopIpc.selectSession);
  const before = await readMainIpcReplies(harness, desktopIpc.selectSession);
  const callsBefore = await readMainIpcCalls(harness, desktopIpc.selectSession);
  await clickSession(window, name);
  await title(window, name);
  await waitForMainIpcCalls(harness, desktopIpc.selectSession, callsBefore + 1);
  expect(await readMainIpcReplies(harness, desktopIpc.selectSession)).toBe(before);
  await waitForMainIpcReplies(harness, desktopIpc.selectSession, before + 1);
  await expect(window.locator("footer.composer")).not.toHaveAttribute("aria-busy", "true");
  await afterAnswer?.();
}

const title = (window: Page, expected: string) =>
  expect(window.locator(".chat-header__title")).toHaveText(expected);

test("the main flows react at once and show pending states while main is slow", async () => {
  test.setTimeout(240_000);
  const userDataDir = await makeUserDataDir();
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const server = await startScriptedOpenAiServer((request) =>
    isTitleRequest(request) ? { text: "Title" } : { chunks: ["Hello ", "world"], pause },
  );
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  let harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("slow-main-walkthrough")],
    scrubProviderEnv: true,
  });

  try {
    let window = await harness.firstWindow();
    await createNamedThread(window, "Alpha");
    await createNamedThread(window, "Bravo");
    await clickSession(window, "Alpha");
    await title(window, "Alpha");
    await slowMainIpc(harness, SLOW);

    // 1. Draft and thread switching.
    const composer = window.getByTestId("composer");
    await composer.fill("alpha draft");
    await switchTo(window, harness, "Bravo");
    await switchTo(window, harness, "Alpha", () => expect(composer).toHaveValue("alpha draft"));

    // 2. Send.
    await switchTo(window, harness, "Bravo");
    await composer.fill("hello there");
    const primary = window.getByTestId("send");
    await beforeMainAnswers(
      harness,
      desktopIpc.submitComposer,
      () => window.getByRole("button", { name: "Send message" }).click(),
      async () => {
        await expect(primary).toHaveAttribute("aria-busy", "true");
        await expect(
          window.locator(".composer__actions").getByRole("status", { name: /^Sending/ }),
        ).toBeVisible();
      },
    );

    // 3. Stream.
    await expect(window.getByTestId("transcript")).toContainText("Hello ");
    await expect(window.getByRole("button", { name: "Stop run" })).toBeVisible();

    // 4. Stop.
    await beforeMainAnswers(
      harness,
      desktopIpc.cancelCurrentRun,
      () => window.getByRole("button", { name: "Stop run" }).click(),
      async () => {
        await expect(primary).toHaveAttribute("aria-busy", "true");
        await expect(
          window.locator(".composer__actions").getByRole("status", { name: /^Stopping/ }),
        ).toBeVisible();
      },
    );
    await expect(window.getByRole("button", { name: "Send message" })).toBeVisible();

    // 5. Settings.
    await beforeMainAnswers(
      harness,
      desktopIpc.setActiveView,
      () =>
        window.locator(".sidebar").getByRole("button", { name: "Settings", exact: true }).click(),
      () => expect(window.getByTestId("settings-surface")).toBeVisible(),
    );

    // 6. Theme.
    await window.getByRole("button", { name: "Appearance", exact: true }).click();
    const group = window.getByRole("radiogroup", { name: "Theme" });
    const dark = group.getByRole("radio", { name: "Dark" });
    await beforeMainAnswers(
      harness,
      desktopIpc.setThemeMode,
      () => dark.check({ force: true }),
      async () => {
        await expect(dark).toBeChecked();
        await expect(group).toHaveAttribute("aria-busy", "true");
        await expect(group.getByRole("status", { name: /^Saving theme/ })).toBeVisible();
      },
    );
    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(composer).toBeVisible();

    // 7. Restart.
    await composer.fill("kept across restart");
    await clearSlowMainIpc(harness);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return [state.composerDraft, state.themeMode];
      })
      .toEqual(["kept across restart", "dark"]);
    await harness.close();
    harness = await launchDesktop(userDataDir, { agentDir, scrubProviderEnv: true });
    window = await harness.firstWindow();
    await expect(window.getByTestId("composer")).toHaveValue("kept across restart");
    expect((await getDesktopState(window)).themeMode).toBe("dark");
    await slowMainIpc(harness, SLOW);

    // 8. Switch after the restart.
    await switchTo(window, harness, "Alpha");
  } finally {
    release();
    await harness.close();
    await server.close();
  }
});
