import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const LINKED_TITLE = "[Build] TASK-77: Fix pnpm check on jk";
const PLAIN_TITLE = "Plain sibling thread";

async function launchWithLinkedThread(name: string) {
  const userDataDir = await makeUserDataDir("pi-backlog-task-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(name);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: PLAIN_TITLE,
    userText: "Synthetic sibling",
    assistantText: "Sibling reply",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: LINKED_TITLE,
    userText: "Synthetic linked thread",
    assistantText: "Linked reply",
  });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  const linkedRow = window
    .locator(".session-row")
    .filter({ has: window.locator(".session-row__backlog-task") });
  const plainRow = window.locator(".session-row", { hasText: PLAIN_TITLE });
  await expect(linkedRow).toHaveCount(1);
  return { harness, linkedRow, plainRow };
}

test("backlog task id is shown under the title", async () => {
  const { harness, linkedRow } = await launchWithLinkedThread("backlog-task-subtitle");
  try {
    const title = linkedRow.locator(".session-row__title");
    const subtitle = linkedRow.locator(".session-row__backlog-task");
    await expect(title).toHaveText("Fix pnpm check on jk");
    await expect(title).toHaveAttribute("title", LINKED_TITLE);
    await expect(subtitle).toHaveText("TASK-77");
    await expect(linkedRow.locator(".session-row__stage")).toHaveText("Build");
    await expect(linkedRow.locator(".session-row__title-line")).not.toContainText("TASK-77");
    const titleBox = await title.boundingBox();
    const subtitleBox = await subtitle.boundingBox();
    expect(titleBox).not.toBeNull();
    expect(subtitleBox).not.toBeNull();
    expect(subtitleBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height - 0.5);
  } finally {
    await harness.close();
  }
});

test("a row without a backlog task id has no subtitle", async () => {
  const { harness, linkedRow, plainRow } = await launchWithLinkedThread("backlog-task-plain");
  try {
    await expect(plainRow).toHaveCount(1);
    await expect(plainRow.locator(".session-row__backlog-task")).toHaveCount(0);
    const plainBox = await plainRow.boundingBox();
    const linkedBox = await linkedRow.boundingBox();
    expect(plainBox).not.toBeNull();
    expect(linkedBox).not.toBeNull();
    expect(plainBox!.height).toBeLessThan(linkedBox!.height);
  } finally {
    await harness.close();
  }
});
