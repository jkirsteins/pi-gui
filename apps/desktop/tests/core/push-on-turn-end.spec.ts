import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);

function reply(request: ScriptedChatRequest) {
  const users = userMessages(request);
  if (users[0]?.startsWith("Role: implementer")) return { text: "Child done" };
  if (users.some((message) => message.includes("Push failed at the end of a turn"))) {
    return { text: "Lead saw the push report" };
  }
  return { text: "Lead ok" };
}

test("a worker's rejected push reaches its lead as a message", async () => {
  test.setTimeout(150_000);
  const repo = await makeGitWorkspace("push-on-turn-end");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const remote = await mkdtemp(join(tmpdir(), "pi-remote-"));
  await run("git", ["init", "--bare", "-b", "main", remote]);
  await run("git", ["remote", "add", "origin", remote], { cwd: repo });
  await run("git", ["push", "-u", "origin", "main"], { cwd: repo });
  await writeFile(
    join(remote, "hooks", "pre-receive"),
    "#!/bin/sh\necho refused by hook >&2\nexit 1\n",
  );
  await chmod(join(remote, "hooks", "pre-receive"), 0o755);
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "pi/ship", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi", "task"), { recursive: true });
  await writeFile(
    join(worktree, ".pi", "task", "state.json"),
    JSON.stringify({ stage: "build", taskName: "Ship it", change: "ship-it" }),
  );
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(join(bin, "gh"), "#!/bin/sh\necho '[]'\n");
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
    await expect.poll(async () => (await sessionOf(rig.window, lead))?.status).toBe("idle");

    // Only now does the worktree get a commit the remote will refuse.
    await writeFile(join(worktree, "work.txt"), "work\n");
    await run("git", ["add", "."], { cwd: worktree });
    await run(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-m", "work"],
      {
        cwd: worktree,
      },
    );

    const REPORT = "Push failed at the end of a turn";
    const isLeadRequest = (request: ScriptedChatRequest) =>
      userMessages(request)[0]?.startsWith("Lead this task.") === true;
    const isChildRequest = (request: ScriptedChatRequest) =>
      userMessages(request)[0]?.startsWith("Role: implementer") === true;
    const leadRequestsBefore = rig.server.requests.filter(isLeadRequest).length;
    const created = await createChild(
      rig.harness,
      lead,
      "Role: implementer | Effort: low | Task: Ship it\nBuild it.",
    );
    const childSessionId = String(created.details?.childSessionId);
    const child = await childOf(rig.window, lead, childSessionId);

    // The lead's first model request after the delivery carries the report; the child's never do.
    await expect
      .poll(() => rig.server.requests.filter(isLeadRequest).length, { timeout: 60_000 })
      .toBeGreaterThan(leadRequestsBefore);
    const firstAfterDelivery = rig.server.requests.filter(isLeadRequest)[leadRequestsBefore];
    expect(userMessages(firstAfterDelivery!).some((message) => message.includes(REPORT))).toBe(
      true,
    );
    const report = rig.server.requests
      .filter(isLeadRequest)
      .flatMap(userMessages)
      .find((message) => message.includes(REPORT));
    expect(report).toContain(childSessionId);
    expect(report).toContain("Branch: pi/ship");
    expect(report).toContain("remote: origin");
    expect(report).toContain("refused by hook");
    const childReports = rig.server.requests
      .filter(isChildRequest)
      .flatMap(userMessages)
      .filter((message) => message.includes(REPORT));
    expect(childReports).toEqual([]);

    // The report is on the lead's own surface before the child's thread is opened.
    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.selectSession(target);
    }, lead);
    await expect(rig.window.getByText(REPORT).first()).toBeVisible({ timeout: 30_000 });
    await expect(rig.window.getByText("Lead saw the push report").first()).toBeVisible({
      timeout: 30_000,
    });

    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.selectSession(target);
    }, childRef(child));
    await expect(rig.window.getByText("Your lead was told").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(rig.window.getByText(REPORT)).toHaveCount(0);
  } finally {
    await rig.close();
  }
});
