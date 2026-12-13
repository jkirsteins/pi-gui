import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nodeExec, type Exec } from "../src/exec.ts";
import { pushGuard, pushTargets, pushVerdict } from "../src/push-guard.ts";

/** A fake exec: `git branch --show-current` names `branch`, and `gh` prints `prs`. */
function fakeExec(branch: string, prs: unknown, ghCode = 0): Exec & { calls: string[][] } {
  const calls: string[][] = [];
  const exec = async (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    if (cmd === "git") return { code: 0, stdout: `${branch}\n`, stderr: "" };
    return ghCode === 0
      ? { code: 0, stdout: JSON.stringify(prs), stderr: "" }
      : { code: ghCode, stdout: "", stderr: "gh: could not reach GitHub" };
  };
  return Object.assign(exec, { calls });
}

test("a push is refused when the branch's pull request is merged", async () => {
  const exec = fakeExec("pi/ship", [{ number: 19, state: "MERGED" }]);
  const verdict = await pushVerdict("/repo/wt", exec);
  assert.equal(verdict.allowed, false);
  assert.match(verdict.allowed ? "" : verdict.reason, /#19/);
  assert.match(verdict.allowed ? "" : verdict.reason, /merged/);
  assert.match(verdict.allowed ? "" : verdict.reason, /Nothing was pushed/);
  assert.deepEqual(exec.calls[1], [
    "gh",
    "pr",
    "list",
    "--head",
    "pi/ship",
    "--state",
    "all",
    "--json",
    "number,state",
  ]);
  // Through the command: a plain push in the thread's folder is judged the same way.
  const guarded = await pushGuard("git add -A && git commit -m 'x' && git push", "/repo/wt", exec);
  assert.equal(guarded?.includes("#19"), true);
});

test("a push is refused when the branch's pull request is closed", async () => {
  const verdict = await pushVerdict(
    "/repo/wt",
    fakeExec("pi/ship", [{ number: 4, state: "CLOSED" }]),
  );
  assert.equal(verdict.allowed, false);
  assert.match(verdict.allowed ? "" : verdict.reason, /#4/);
  assert.match(verdict.allowed ? "" : verdict.reason, /closed/);
  assert.match(verdict.allowed ? "" : verdict.reason, /Nothing was pushed/);
});

test("a push goes ahead when the branch has an open pull request or none", async () => {
  const open = fakeExec("pi/ship", [
    { number: 25, state: "OPEN" },
    { number: 11, state: "CLOSED" },
  ]);
  assert.deepEqual(await pushVerdict("/repo/wt", open), { allowed: true });
  assert.deepEqual(await pushVerdict("/repo/wt", fakeExec("pi/ship", [])), { allowed: true });
  // A command without a push never asks gh.
  const quiet = fakeExec("pi/ship", [{ number: 19, state: "MERGED" }]);
  assert.equal(await pushGuard("git status && git log --oneline -3", "/repo/wt", quiet), undefined);
  assert.equal(await pushGuard('git commit -m "how to git push"', "/repo/wt", quiet), undefined);
  assert.deepEqual(quiet.calls, []);
});

test("a push to another checkout is judged by that checkout's branch", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "push-guard-")));
  const primary = join(root, "primary");
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  execFileSync("git", ["init", "-q", "-b", "jk", primary]);
  writeFileSync(join(primary, "README.md"), "x\n");
  git(primary, "add", ".");
  git(
    primary,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.invalid",
    "commit",
    "-q",
    "-m",
    "i",
  );
  const wt = join(root, "wt");
  git(primary, "worktree", "add", "-q", wt, "-b", "pi/ship");

  // Real git tells the branches apart; gh says the task branch's pull request is merged
  // and the base branch has none.
  const prsByBranch: Record<string, unknown> = {
    "pi/ship": [{ number: 19, state: "MERGED" }],
    jk: [],
  };
  const exec: Exec = async (cmd, args, options) =>
    cmd === "gh"
      ? { code: 0, stdout: JSON.stringify(prsByBranch[args[3] ?? ""] ?? []), stderr: "" }
      : nodeExec(cmd, args, options);

  assert.deepEqual(pushTargets(`git -C ${primary} push origin jk`, wt), [primary]);
  assert.deepEqual(pushTargets(`cd ${primary} && git pull && git push`, wt), [primary]);
  assert.deepEqual(pushTargets("cd ../primary; git -c core.x=y push", wt), [primary]);
  assert.deepEqual(pushTargets(`git -C "${primary}" push`, wt), [primary]);
  assert.deepEqual(pushTargets("git push -u origin HEAD", wt), [wt]);
  assert.deepEqual(pushTargets(`git --git-dir ${primary}/.git push origin jk`, wt), []);
  assert.deepEqual(pushTargets(`git --work-tree=${primary} push`, wt), []);

  assert.equal(await pushGuard(`git -C ${primary} push origin jk`, wt, exec), undefined);
  assert.equal(
    await pushGuard(`cd ${primary} && git merge pi/ship && git push`, wt, exec),
    undefined,
  );
  assert.match((await pushGuard("git push", wt, exec)) ?? "", /#19.*merged/);
  assert.match((await pushGuard(`cd ${wt} && git push`, primary, exec)) ?? "", /#19.*merged/);
});

test("a push goes ahead when gh cannot answer", async () => {
  assert.deepEqual(await pushVerdict("/repo/wt", fakeExec("pi/ship", [], 1)), { allowed: true });
  // A hanging gh: it answers only because the guard bounds the call, and then it is killed and
  // reports no exit code of its own. Without a bound it would block the push forever.
  let ghTimeoutMs: number | undefined;
  const hanging: Exec = async (cmd, _args, options) => {
    if (cmd === "git") return { code: 0, stdout: "pi/ship\n", stderr: "" };
    ghTimeoutMs = options.timeoutMs;
    return { code: 1, stdout: "", stderr: "Command failed: timed out" };
  };
  assert.deepEqual(await pushVerdict("/repo/wt", hanging), { allowed: true });
  assert.ok(
    typeof ghTimeoutMs === "number" &&
      Number.isFinite(ghTimeoutMs) &&
      ghTimeoutMs > 0 &&
      ghTimeoutMs <= 60_000,
    `the gh call must carry a finite timeout, got ${String(ghTimeoutMs)}`,
  );
  // Output that is not the expected list, and a detached HEAD, do not block either.
  assert.deepEqual(await pushVerdict("/repo/wt", fakeExec("pi/ship", "oops")), { allowed: true });
  assert.deepEqual(await pushVerdict("/repo/wt", fakeExec("", [{ number: 1, state: "MERGED" }])), {
    allowed: true,
  });
});
