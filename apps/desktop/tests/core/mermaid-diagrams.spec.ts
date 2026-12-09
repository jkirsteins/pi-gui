import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  appendMessagesToSessionFile,
  sessionFilePathFromCatalog,
  type SeededSessionFileMessage,
} from "../helpers/session-file";

interface SeedThread {
  readonly title: string;
  readonly messages: readonly SeededSessionFileMessage[];
}

/** Creates the named threads (the last one stays selected), seeds them, and relaunches. */
async function launchSeeded(workspaceName: string, threads: readonly SeedThread[]) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(workspaceName);
  const firstRun = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const refs: SessionRef[] = [];
  try {
    const window = await firstRun.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    for (const thread of threads) {
      await createNamedThread(window, thread.title);
      const state = await getDesktopState(window);
      refs.push({ workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId });
    }
  } finally {
    await firstRun.close();
  }
  for (const [index, thread] of threads.entries()) {
    const sessionFilePath = await sessionFilePathFromCatalog(userDataDir, refs[index]!);
    await appendMessagesToSessionFile(sessionFilePath, [...thread.messages]);
  }
  const harness = await launchDesktop(userDataDir, { testMode: "background" });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  return { harness, window, userDataDir, workspacePath, refs };
}

const flowchart = (from: string, to: string) => ["```mermaid", "flowchart TD", `  A[${from}] --> B[${to}]`, "```"].join("\n");

function diagramBlocks(row: Locator): Locator {
  return row.getByTestId("mermaid-block");
}

test("a closed mermaid block renders as a diagram and other code blocks stay code", async () => {
  test.setTimeout(90_000);
  const text = [
    "Here is the flow.",
    "",
    flowchart("Start", "Done"),
    "",
    "```ts",
    "const answer: number = 42;",
    "```",
  ].join("\n");
  const { harness, window } = await launchSeeded("mermaid-basic", [
    {
      title: "Diagram thread",
      messages: [
        { role: "user", text: "Draw it." },
        { role: "assistant", text },
      ],
    },
  ]);
  try {
    const row = window.locator(".timeline-item--assistant", { hasText: "Here is the flow." });
    const block = diagramBlocks(row);
    await expect(block).toHaveCount(1);
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 30_000 });
    await expect(block.locator("svg")).toContainText("Start");
    await expect(block.locator("svg")).toContainText("Done");
    await expect(row).not.toContainText("flowchart TD");
    await expect(row).not.toContainText("```");
    const tsCode = row.locator("pre > code", { hasText: "const answer: number = 42;" });
    await expect(tsCode).toHaveCount(1);
    await expect(block.locator("pre")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
