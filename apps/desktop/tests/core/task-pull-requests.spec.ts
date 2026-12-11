import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import { startThreadFromSurface, waitForWorkspaceByPath } from "../helpers/electron-app";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  makeLifecycleTaskWorktree,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";

const PR_URL = "https://github.com/acme/widgets/pull/42";
const OPEN_PR = {
  url: PR_URL,
  repository: "acme/widgets",
  number: 42,
  state: "open",
};

function reply(request: ScriptedChatRequest) {
  if (userMessages(request).some((message) => message.includes("WORKER OPENS PR"))) {
    const finished = request.messages.some((message) => message.role === "tool");
    return finished
      ? { text: "Worker done" }
      : { tool: "bash", args: { command: "gh pr create --fill" } };
  }
  return { text: "Lead ok" };
}

test("a worker's new pull request reaches the lead's state", async () => {
  test.setTimeout(120_000);
  const worktree = await makeLifecycleTaskWorktree("ship");
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list"*) echo '[]' ;;`,
      `  "pr create"*) echo '${PR_URL}' ;;`,
      `  "pr view"*) echo '{"number":42,"url":"${PR_URL}","state":"OPEN","isDraft":false}' ;;`,
      "  *) exit 1 ;;",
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
    await waitForWorkspaceByPath(rig.window, worktree);
    await startThreadFromSurface(rig.window, { prompt: "Lead this task." });
    await expect(
      rig.window
        .locator(".timeline-item--assistant .message__content")
        .filter({ hasText: "Lead ok" }),
    ).toBeVisible({ timeout: 30_000 });
    const lead = await selectedRef(rig.window);

    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.pullRequests, { timeout: 30_000 })
      .toEqual([]);

    const created = await createChild(
      rig.harness,
      lead,
      "Role: implementer | Effort: low | Task: Ship it\nWORKER OPENS PR",
    );
    const worker = childRef(
      await childOf(rig.window, lead, String(created.details?.childSessionId)),
    );

    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.pullRequests, { timeout: 30_000 })
      .toEqual([OPEN_PR]);
    await expect
      .poll(async () => (await sessionOf(rig.window, worker))?.pullRequests, { timeout: 30_000 })
      .toEqual([OPEN_PR]);
  } finally {
    await rig.close();
  }
});
