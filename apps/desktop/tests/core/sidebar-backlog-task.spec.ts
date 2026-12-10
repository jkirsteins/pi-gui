import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createSessionViaIpc,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  createBacklogFixture,
  launchBacklogFixture,
  writeBacklogFixture,
} from "../helpers/backlog-fixtures";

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

test("a workspace path with a newline keeps its backlog link and shortcut badge", async () => {
  test.skip(process.platform === "win32", "Windows folder names cannot hold a newline");
  test.setTimeout(90_000);
  const fixture = await createBacklogFixture();
  const oddPath = await makeGitWorkspace("newline\nworkspace");
  await writeBacklogFixture(oddPath, "alpha");
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha, oddPath],
  });
  try {
    await createSessionViaIpc(window, fixture.alpha, "[Build] TASK-2: Control title");
    await createSessionViaIpc(window, oddPath, "[Build] TASK-2: Odd title");
    expect((await getDesktopState(window)).selectedWorkspaceId).toBe(oddPath);
    const control = window.locator(".session-row").filter({ hasText: "Control title" });
    const odd = window.locator(".session-row").filter({ hasText: "Odd title" });
    const backlogButton = (row: typeof odd) =>
      row.getByRole("button", { name: "Open TASK-2 in Backlog" });
    await expect(backlogButton(control)).toBeVisible();
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await window.keyboard.down(modifier);
    try {
      await expect(control).toHaveAttribute("data-thread-shortcut", /^[0-9]+$/);
      await expect(odd).toHaveAttribute("data-thread-shortcut", /^[0-9]+$/);
      await expect(backlogButton(odd)).toHaveCount(1);
    } finally {
      await window.keyboard.up(modifier);
    }
  } finally {
    await harness.close();
  }
});
