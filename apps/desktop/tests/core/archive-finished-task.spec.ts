import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  getDesktopState,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  selectedRef,
  startStopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const MOVE_TO_DONE = "MOVE TO DONE";
const QUESTION = "PR #21 merged. Mark Finished task done?";

/** The lead calls set_stage done when told to; every other thread just answers. */
function reply(request: ScriptedChatRequest) {
  const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
  if (request.messages[lastUser]?.content.includes(MOVE_TO_DONE)) {
    const afterIt = request.messages.slice(lastUser + 1).filter((m) => m.role === "tool");
    return afterIt.length === 0
      ? { tool: "set_stage", args: { stage: "done", summary: "Ships it." } }
      : { text: "Task is done" };
  }
  return { text: "Lead ok" };
}

test("done and archive archives the lead and its workers and shows New thread", async () => {
  test.setTimeout(150_000);
  const repo = await makeGitWorkspace("archive-finished-task");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "pi/ship", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Finished task", change: "finished-task" }),
  );
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list"*) echo '[{"number":21,"state":"MERGED"}]' ;;`,
      `  *) echo '{"number":21,"state":"MERGED","isDraft":false,"mergeable":"UNKNOWN","statusCheckRollup":[]}' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const rig = await startStopWorkRig({
    workspacePath: worktree,
    reply,
    envOverrides: {
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
  });
  try {
    const { window, harness } = rig;
    await waitForWorkspaceByPath(window, worktree);
    await startThreadFromSurface(window, { prompt: "Lead this task." });
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Lead ok" }),
    ).toBeVisible({ timeout: 30_000 });
    const lead = await selectedRef(window);
    const created = await createChild(
      harness,
      lead,
      "Role: implementer | Effort: low | Task: Finished task\nSay hello.",
    );
    const worker = childRef(await childOf(window, lead, String(created.details?.childSessionId)));
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === worker.sessionId)?.status;
      })
      .toBe("idle");

    await window.getByTestId("composer").fill(MOVE_TO_DONE);
    await window.keyboard.press("Enter");
    const card = window.getByRole("region", { name: QUESTION });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await answerCard(window, "Done and archive", undefined, card);

    await expect
      .poll(
        async () => {
          const state = await getDesktopState(window);
          return state.workspaces
            .flatMap((workspace) => workspace.sessions)
            .filter((session) => session.archivedAt)
            .map((session) => session.id)
            .sort();
        },
        { timeout: 30_000 },
      )
      .toEqual([lead.sessionId, worker.sessionId].sort());
    const state = await getDesktopState(window);
    expect(state.activeView).toBe("new-thread");
    const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
    expect(sessions.filter((session) => session.status === "running")).toEqual([]);
    const pending = Object.values(state.sessionExtensionUiBySession).reduce(
      (total, ui) => total + ui.pendingDialogs.length,
      0,
    );
    expect(pending).toBe(0);
  } finally {
    await rig.close();
  }
});
