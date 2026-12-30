import { expect, test, type Page } from "@playwright/test";
import {
  clickSession,
  createNamedThread,
  getDesktopState,
  makeUserDataDir,
  makeWorkspace,
  writeProjectExtension,
} from "../helpers/electron-app";
import {
  isTitleRequest,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";
import { timeUntil } from "../helpers/shown-timing";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";

const reply = (request: ScriptedChatRequest) => ({
  text: `answer to ${userMessages(request).at(-1)}`,
});

/** `/jump` switches to the answer to "one"; `/jump send` then also sends a message. */
const JUMP_EXTENSION = `export default function (pi) {
  pi.registerCommand("jump", {
    description: "Jump to the first answer",
    handler: async (args, ctx) => {
      const answer = ctx.sessionManager
        .getEntries()
        .find((entry) => entry.type === "message" && entry.message.role === "assistant");
      await ctx.navigateTree(answer.id);
      if (args.trim() === "send") pi.sendUserMessage("from the extension");
    },
  });
}
`;

async function runCommand(window: Page, text: string) {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
}

/** The roles and texts the model got with the latest message of a thread. */
function lastModelInput(rig: StopWorkRig) {
  return rig.server.requests
    .filter((request) => !isTitleRequest(request))
    .at(-1)!
    .messages.filter((message) => message.role !== "system")
    .map((message) => [message.role, message.content]);
}

async function expectIdle(window: Page) {
  await expect
    .poll(async () =>
      (await getDesktopState(window)).workspaces
        .flatMap((workspace) => workspace.sessions)
        .every((session) => session.status === "idle"),
    )
    .toBe(true);
}

async function send(window: Page, text: string) {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
  await expect(window.getByTestId("transcript")).toContainText(`answer to ${text}`);
  await expectIdle(window);
}

async function openThread(window: Page, title: string) {
  await clickSession(window, title);
  await expect(window.locator(".chat-header__title")).toHaveText(title);
}

async function openTree(window: Page) {
  const composer = window.getByTestId("composer");
  await composer.fill("/tree");
  await composer.press("Enter");
  await expect(window.getByTestId("tree-modal-list")).toBeVisible();
}

/** A thread named "Main" with "one", "two" and their answers, and a second thread. */
async function seedThread(window: Page) {
  await createNamedThread(window, "Other");
  await createNamedThread(window, "Main");
  await send(window, "one");
  await send(window, "two");
}

/** Picks a row in `/tree` and arms `armed`, if given, right before the click that switches. */
async function switchTo<T>(window: Page, row: string, armed?: () => Promise<T>) {
  await openTree(window);
  const modal = window.getByTestId("tree-modal");
  await modal.locator(".tree-row__content", { hasText: row }).click();
  await modal.getByRole("button", { name: "Continue" }).click();
  await modal.getByRole("button", { name: "No summary" }).click();
  const result = await armed?.();
  await modal.getByRole("button", { name: "Switch branch" }).click();
  await expect(modal).toHaveCount(0);
  return result;
}

async function expectFirstBranch(window: Page) {
  const transcript = window.getByTestId("transcript");
  await expect(transcript).toContainText("answer to one");
  await expect(transcript).not.toContainText("two");
}

async function withRig(
  run: (rig: () => StopWorkRig, restart: () => Promise<void>) => Promise<void>,
) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("tree-branch-switch");
  await writeProjectExtension(workspacePath, "jump.ts", JUMP_EXTENSION);
  const start = () => startStopWorkRig({ workspacePath, userDataDir, reply });
  let rig = await start();
  try {
    await run(
      () => rig,
      async () => {
        await rig.close();
        rig = await start();
      },
    );
  } finally {
    await rig.close();
  }
}

test("The chosen branch shows at once and stays after a thread switch", async () => {
  test.setTimeout(120_000);
  await withRig(async (rig) => {
    const window = rig().window;
    await seedThread(window);

    const times: number[] = [];
    for (let round = 0; round < 4; round += 1) {
      if (round > 0) {
        await switchTo(window, "answer to two");
        await expect(window.getByTestId("transcript")).toContainText("answer to two");
      }
      const elapsed = await switchTo(window, "answer to one", () =>
        timeUntil(window, [
          { selector: "[data-testid=transcript]", text: "two", count: 0 },
          { selector: "[data-testid=transcript]", text: "answer to one", count: 1 },
        ]),
      );
      times.push(await elapsed!());
      await expectFirstBranch(window);
    }
    const sorted = [...times].sort((a, b) => a - b);
    console.log("switch times (ms)", times.map(Math.round));
    expect((sorted[1]! + sorted[2]!) / 2).toBeLessThanOrEqual(150);

    await openThread(window, "Other");
    await openThread(window, "Main");
    await expectFirstBranch(window);
    // Opening a thread reads the transcript again, which may land after the cached one shows.
    await window.waitForTimeout(1_000);
    await expectFirstBranch(window);
  });
});

test("The chosen branch survives a restart", async () => {
  test.setTimeout(120_000);
  await withRig(async (rig, restart) => {
    await seedThread(rig().window);
    await switchTo(rig().window, "answer to one");
    await restart();

    const window = rig().window;
    await openThread(window, "Main");
    await expectFirstBranch(window);

    await openTree(window);
    // The exact list, so there is no row for the saved switch.
    await expect(window.getByTestId("tree-modal-list").locator(".tree-row")).toHaveText([
      /\[system\]$/,
      /user: one$/,
      /assistant: answer to one +← current$/,
      /user: two$/,
      /assistant: answer to two$/,
    ]);
    await window.getByRole("button", { name: "Close tree modal" }).click();

    await send(window, "three");
    expect(lastModelInput(rig())).toEqual([
      ["user", "one"],
      ["assistant", "answer to one"],
      ["user", "three"],
    ]);
  });
});

test("An extension switches the branch and sends a message", async () => {
  test.setTimeout(120_000);
  await withRig(async (rig) => {
    const window = rig().window;
    await seedThread(window);

    await runCommand(window, "/jump send");

    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("answer to from the extension");
    await expectIdle(window);
    await expect(transcript).not.toContainText("two");
    const shown = await transcript.innerText();
    expect(shown.match(/^one$/gm)).toHaveLength(1);
    expect(shown.match(/answer to one/g)).toHaveLength(1);
    expect(shown.match(/answer to from the extension/g)).toHaveLength(1);
    expect(lastModelInput(rig())).toEqual([
      ["user", "one"],
      ["assistant", "answer to one"],
      ["user", "from the extension"],
    ]);
  });
});

test("A switch by an extension survives a restart", async () => {
  test.setTimeout(120_000);
  await withRig(async (rig, restart) => {
    await seedThread(rig().window);

    await runCommand(rig().window, "/jump ");
    await expectFirstBranch(rig().window);
    await restart();

    await openThread(rig().window, "Main");
    await expectFirstBranch(rig().window);
  });
});
