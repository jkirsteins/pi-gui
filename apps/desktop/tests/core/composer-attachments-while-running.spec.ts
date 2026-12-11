import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  pasteTinyPng,
  seedAgentDir,
} from "../helpers/electron-app";
import { startHangingOpenAiServer } from "../helpers/hanging-openai-server";

async function launchOnSlowProvider(workspaceName: string) {
  const server = await startHangingOpenAiServer();
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(workspaceName);
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["slow-test/slow"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    `${JSON.stringify(
      { defaultProvider: "slow-test", defaultModel: "slow", enabledModels: ["slow-test/slow"] },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(agentDir, "models.json"),
    `${JSON.stringify(
      {
        providers: {
          "slow-test": {
            baseUrl: server.baseUrl,
            api: "openai-completions",
            apiKey: "unused",
            models: [{ id: "slow", input: ["text", "image"] }],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  return { server, harness };
}

// The submit IPC resolves only when the agent turn ends. The composer used to hide every
// attachment until then, so an image pasted during a run was stored and sent but never shown.
test("shows an image pasted while the thread is running", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchOnSlowProvider("composer-attachments-while-running");

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Paste while running");
    const composer = window.getByTestId("composer");
    const attachments = window.locator(".composer-attachment--image");

    await pasteTinyPng(window, "sent-with-first-prompt.png");
    await expect(attachments).toHaveCount(1);
    await composer.fill("Look at this screenshot");
    await composer.press("Enter");

    // The sent image leaves the composer at once, while the turn is still in flight.
    await expect(attachments).toHaveCount(0);
    await expect.poll(() => server.pendingRequestCount()).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
        return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId)?.status;
      })
      .toBe("running");

    await pasteTinyPng(window, "pasted-during-run.png");
    await expect
      .poll(async () => (await getDesktopState(window)).composerAttachments.map((a) => a.name))
      .toEqual(["pasted-during-run.png"]);
    await expect(attachments).toHaveCount(1);
    await expect(
      attachments.getByRole("button", { name: "Remove pasted-during-run.png" }),
    ).toBeVisible();

    // The next message, queued behind the running turn, takes the image with it.
    await composer.fill("And this one");
    await composer.press("Enter");
    await expect
      .poll(async () =>
        (await getDesktopState(window)).queuedComposerMessages.map((message) => ({
          text: message.text,
          attachments: message.attachments.map((attachment) => attachment.name),
        })),
      )
      .toEqual([{ text: "And this one", attachments: ["pasted-during-run.png"] }]);
    await expect(attachments).toHaveCount(0);
    expect((await getDesktopState(window)).composerAttachments).toEqual([]);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("the image viewer shows the name of a sent and a queued image attachment", async () => {
  test.setTimeout(60_000);
  const { server, harness } = await launchOnSlowProvider("composer-attachments-viewer-names");

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Attachment viewer names");
    const composer = window.getByTestId("composer");

    await pasteTinyPng(window, "sent-with-first-prompt.png");
    await composer.fill("Look at this screenshot");
    await composer.press("Enter");
    await expect.poll(() => server.pendingRequestCount()).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
        return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId)?.status;
      })
      .toBe("running");

    await pasteTinyPng(window, "pasted-during-run.png");
    await composer.fill("And this one");
    await composer.press("Enter");
    await expect
      .poll(async () => (await getDesktopState(window)).queuedComposerMessages.length)
      .toBe(1);

    const viewer = window.getByTestId("image-viewer");
    const name = window.getByTestId("image-viewer-name");
    await window
      .locator(".timeline-item__attachments")
      .getByRole("button", { name: "View sent-with-first-prompt.png" })
      .click();
    await expect(name).toHaveText("sent-with-first-prompt.png");
    await expect(viewer.getByRole("button", { name: "Previous image" })).toHaveCount(0);
    await expect(viewer.getByRole("button", { name: "Next image" })).toHaveCount(0);
    await window.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);

    await window
      .locator(".queued-composer-attachment")
      .getByRole("button", { name: "View pasted-during-run.png" })
      .click();
    await expect(name).toHaveText("pasted-during-run.png");
    await expect(viewer.getByRole("button", { name: "Previous image" })).toHaveCount(0);
    await expect(viewer.getByRole("button", { name: "Next image" })).toHaveCount(0);
  } finally {
    await harness.close();
    await server.close();
  }
});
