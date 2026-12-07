import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
} from "../helpers/electron-app";

test("selectSession picks the right row when two lifecycle titles share a task name", async () => {
  const userDataDir = await makeUserDataDir("pi-app-user-data-");
  const workspacePath = await makeWorkspace("session-row-selection");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const titles = ["[Build] TASK-147: Parser rework", "[Design] TASK-214: Parser rework", "Plain"];
    for (const title of titles) await createNamedThread(window, title);
    for (const title of [...titles, ...titles].reverse()) {
      await selectSession(window, title);
    }
  } finally {
    await harness.close();
  }
});
