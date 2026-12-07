import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { test } from "node:test";
import { nodeExec, type Exec } from "../src/exec.ts";
import { turnEndPush } from "../src/turn-end-push.ts";

const ID = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...ID, ...args], { cwd, stdio: "pipe", encoding: "utf8" }).trim();
const temp = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), `${name}-`)));

/** A bare remote, a primary checkout on `jk` and a fake `gh` that lists no pull requests. */
function setUp(
  options: { hook?: string; gh?: (primary: string) => string; primaryName?: string } = {},
) {
  const base = temp("turn-end-git");
  const remote = join(base, "remote.git");
  const primary = join(base, options.primaryName ?? "primary");
  git(base, "init", "-q", "--bare", "-b", "jk", remote);
  mkdirSync(primary);
  git(primary, "init", "-q", "-b", "jk");
  writeFileSync(join(primary, "README.md"), "x\n");
  writeFileSync(join(primary, ".gitignore"), "*.log\n");
  git(primary, "add", ".");
  git(primary, "commit", "-q", "-m", "init");
  git(primary, "remote", "add", "origin", remote);
  git(primary, "push", "-q", "-u", "origin", "jk");
  if (options.hook) {
    writeFileSync(join(remote, "hooks", "pre-receive"), options.hook);
    chmodSync(join(remote, "hooks", "pre-receive"), 0o755);
  }
  const bin = join(base, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n${options.gh?.(primary) ?? ""}\necho '[]'\n`);
  chmodSync(join(bin, "gh"), 0o755);
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  const setGh = (body: string) => writeFileSync(join(bin, "gh"), `#!/bin/sh\n${body}\necho '[]'\n`);
  const exclude = join(primary, ".git", "info", "exclude");
  writeFileSync(exclude, `${readFileSync(exclude, "utf8")}.pi/task/\n`);
  const worktree = (name: string) => {
    const wt = join(base, name);
    git(primary, "worktree", "add", "-q", wt, "-b", `pi/${name}`);
    return wt;
  };
  const calls: string[] = [];
  const exec: Exec = (cmd, args, opts) => {
    calls.push(`${cmd} ${args.join(" ")}`);
    return nodeExec(cmd, args, opts);
  };
  const pushes = () => calls.filter((c) => c.startsWith("git push"));
  const turnEnd = (wt: string, role = "implementer") =>
    turnEndPush({
      exec,
      worktree: wt,
      primary,
      role,
      title: "Implementer: ship",
      sessionId: "sess-1",
    });
  const remoteHead = (branch: string) => {
    try {
      return git(
        base,
        "--git-dir",
        remote,
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/heads/${branch}`,
      );
    } catch {
      return undefined;
    }
  };
  return { base, remote, primary, worktree, turnEnd, remoteHead, calls, pushes, setGh };
}

test("a worktree's uncommitted work is committed without ignored files and pushed", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const before = git(wt, "rev-parse", "HEAD");
  writeFileSync(join(wt, "new.txt"), "n\n");
  writeFileSync(join(wt, "README.md"), "changed\n");
  writeFileSync(join(wt, "debug.log"), "ignored\n");
  mkdirSync(join(wt, ".pi", "task"), { recursive: true });
  writeFileSync(join(wt, ".pi", "task", "state.json"), "{}\n");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(wt, "rev-list", "--count", `${before}..HEAD`), "1");
  assert.deepEqual(git(wt, "show", "--name-only", "--format=", "HEAD").split("\n").sort(), [
    "README.md",
    "new.txt",
  ]);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
});

test("a lead's or reviewer's turn end pushes existing commits and commits nothing", async () => {
  for (const role of ["lead", "reviewer"]) {
    const t = setUp();
    const wt = t.worktree(`task-${role}`);
    writeFileSync(join(wt, "kept.txt"), "k\n");
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", "work");
    const head = git(wt, "rev-parse", "HEAD");
    writeFileSync(join(wt, "README.md"), "changed\n");
    writeFileSync(join(wt, "loose.txt"), "l\n");
    const result = await t.turnEnd(wt, role);
    assert.equal(result.report, undefined, role);
    assert.equal(t.remoteHead(`pi/task-${role}`), head, role);
    assert.equal(git(wt, "rev-parse", "HEAD"), head, role);
    assert.equal(git(wt, "status", "--porcelain"), "M README.md\n?? loose.txt", role);
  }
});

test("a branch's first push sets its upstream", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  writeFileSync(join(wt, "a.txt"), "a\n");
  git(wt, "add", ".");
  git(wt, "commit", "-q", "-m", "a");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
  assert.equal(git(wt, "rev-parse", "--abbrev-ref", "@{u}"), "origin/pi/task");
});

test("the primary checkout's ahead commits are all pushed, backlog or not", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  mkdirSync(join(t.primary, "backlog"));
  writeFileSync(join(t.primary, "backlog", "task-1.md"), "t\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "Update task");
  writeFileSync(join(t.primary, "src.ts"), "s\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "code");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("jk"), git(t.primary, "rev-parse", "HEAD"));
});

test("the primary checkout's uncommitted changes are never committed", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  writeFileSync(join(t.primary, "README.md"), "changed\n");
  writeFileSync(join(t.primary, "staged.txt"), "s\n");
  git(t.primary, "add", "staged.txt");
  writeFileSync(join(t.primary, "untracked.txt"), "u\n");
  const snapshot = () => ({
    head: git(t.primary, "rev-parse", "HEAD"),
    status: git(t.primary, "status", "--porcelain"),
    index: git(t.primary, "ls-files", "-s"),
    cached: git(t.primary, "diff", "--cached"),
    files: ["README.md", "staged.txt", "untracked.txt"].map((f) =>
      readFileSync(join(t.primary, f), "utf8"),
    ),
  });
  const before = snapshot();
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.deepEqual(snapshot(), before);
  assert.equal(t.remoteHead("jk"), before.head);
  assert.deepEqual(t.pushes(), []);
  assert.deepEqual(
    t.calls.filter((c) => /^git (add|commit|stash|reset|checkout)/.test(c)),
    [],
  );
});

test("a rejected push keeps the local commits and reports thread, repository, branch, remote and git's output", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const other = join(t.base, "other");
  git(t.base, "clone", "-q", t.remote, other);
  writeFileSync(join(other, "theirs.txt"), "t\n");
  git(other, "add", ".");
  git(other, "commit", "-q", "-m", "theirs");
  git(other, "push", "-q", "origin", "jk");
  const remoteBefore = t.remoteHead("jk");
  writeFileSync(join(t.primary, "mine.txt"), "m\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "mine");
  const head = git(t.primary, "rev-parse", "HEAD");
  const result = await t.turnEnd(wt, "designer");
  assert.equal(git(t.primary, "rev-parse", "HEAD"), head);
  assert.equal(t.remoteHead("jk"), remoteBefore);
  const report = result.report ?? "";
  for (const part of [
    "Implementer: ship",
    t.primary,
    "the primary checkout",
    "Branch: jk",
    "remote: origin",
    "Commits not on the remote: 1",
    "[rejected] (fetch first)",
    "(designer, session id sess-1)",
  ]) {
    assert.ok(report.includes(part), `${part}\n${report}`);
  }
  assert.ok(existsSync(join(t.primary, ".git", "pi-lifecycle", "push-holds.json")));
});

test("two threads settling at once push the primary checkout once and report nothing", async () => {
  const t = setUp({ hook: "#!/bin/sh\nsleep 1\nexit 0\n" });
  const first = t.worktree("one");
  const second = t.worktree("two");
  writeFileSync(join(t.primary, "backlog.md"), "b\n");
  git(t.primary, "add", ".");
  git(t.primary, "commit", "-q", "-m", "Update task");
  const results = await Promise.all([t.turnEnd(first, "lead"), t.turnEnd(second, "lead")]);
  assert.deepEqual(
    results.map((r) => r.report),
    [undefined, undefined],
  );
  assert.equal(t.remoteHead("jk"), git(t.primary, "rev-parse", "HEAD"));
  assert.equal(
    t.pushes().filter((c) => c.includes("refs/heads/jk")).length,
    1,
    t.pushes().join("\n"),
  );
});

const rejectAll = (t: { remote: string }) => {
  writeFileSync(
    join(t.remote, "hooks", "pre-receive"),
    "#!/bin/sh\necho refused by hook >&2\nexit 1\n",
  );
  chmodSync(join(t.remote, "hooks", "pre-receive"), 0o755);
};

const commitFile = (dir: string, name: string) => {
  writeFileSync(join(dir, name), `${name}\n`);
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", name);
};

test("a checkout switched to another branch while gh runs publishes nothing", async () => {
  const t = setUp({
    gh: (primary) => `git -C '${primary}' checkout -q jk-desc`,
  });
  const wt = t.worktree("task");
  commitFile(t.primary, "mine.txt");
  git(t.primary, "branch", "jk-desc");
  git(t.primary, "checkout", "-q", "jk-desc");
  commitFile(t.primary, "descendant.txt");
  git(t.primary, "checkout", "-q", "jk");
  const base = t.remoteHead("jk");
  const desc = git(t.primary, "rev-parse", "jk-desc");
  const result = await t.turnEnd(wt);
  assert.equal(git(t.primary, "branch", "--show-current"), "jk-desc");
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("jk"), base);
  assert.notEqual(t.remoteHead("jk"), desc);
});

test("a primary checkout whose git folder is elsewhere is never committed in", async () => {
  const t = setUp();
  const base = temp("separate");
  const gitdir = join(base, "elsewhere.git");
  const sep = join(base, "sep");
  mkdirSync(sep);
  git(sep, "init", "-q", "-b", "main", `--separate-git-dir=${gitdir}`);
  writeFileSync(join(sep, "README.md"), "x\n");
  git(sep, "add", ".");
  git(sep, "commit", "-q", "-m", "init");
  git(sep, "remote", "add", "origin", t.remote);
  writeFileSync(join(sep, "loose.txt"), "loose\n");
  const head = git(sep, "rev-parse", "HEAD");
  const result = await t.turnEnd(sep);
  assert.equal(result.report, undefined);
  assert.equal(git(sep, "rev-parse", "HEAD"), head);
  assert.equal(git(sep, "status", "--porcelain"), "?? loose.txt");
  assert.deepEqual(t.pushes(), []);
});

test("an unresolved cherry-pick --no-commit is neither committed nor pushed", async () => {
  const t = setUp();
  commitFile(t.primary, "clash");
  git(t.primary, "push", "-q", "origin", "jk");
  git(t.primary, "branch", "other");
  const wt = t.worktree("task");
  writeFileSync(join(wt, "clash"), "mine\n");
  git(wt, "commit", "-q", "-am", "mine");
  git(t.primary, "checkout", "-q", "other");
  writeFileSync(join(t.primary, "clash"), "theirs\n");
  git(t.primary, "commit", "-q", "-am", "theirs");
  git(t.primary, "checkout", "-q", "jk");
  const theirs = git(t.primary, "rev-parse", "other");
  assert.throws(() => git(wt, "cherry-pick", "--no-commit", theirs));
  assert.match(git(wt, "status", "--porcelain"), /^(AA|UU) clash/m);
  const head = git(wt, "rev-parse", "HEAD");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(wt, "rev-parse", "HEAD"), head);
  assert.equal(t.remoteHead("pi/task"), undefined);
  assert.match(git(wt, "status", "--porcelain"), /clash/);
});

test("a worktree's untracked files are committed even when git hides untracked files", async () => {
  const t = setUp();
  git(t.primary, "config", "status.showUntrackedFiles", "no");
  const wt = t.worktree("task");
  writeFileSync(join(wt, "only-untracked.txt"), "u\n");
  assert.equal(git(wt, "status", "--porcelain"), "");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(wt, "show", "--name-only", "--format=", "HEAD"), "only-untracked.txt");
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
});

test("a remote whose name looks like an option is still the remote that is pushed to", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  git(t.primary, "config", "remote.--dry-run.url", t.remote);
  git(t.primary, "config", "branch.pi/task.remote", "--dry-run");
  commitFile(wt, "a.txt");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
});

test("a failed push is reported when only a tag has the commit", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  commitFile(wt, "a.txt");
  git(wt, "push", "-q", t.remote, "HEAD:refs/tags/v/refs/heads/pi/task");
  rejectAll(t);
  const result = await t.turnEnd(wt);
  assert.match(result.report ?? "", /refused by hook/);
  assert.equal(t.remoteHead("pi/task"), undefined);
});

test("a failed push is reported when the push URL differs from the fetch URL", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const mirror = join(t.base, "mirror.git");
  git(t.base, "init", "-q", "--bare", "-b", "jk", mirror);
  writeFileSync(
    join(mirror, "hooks", "pre-receive"),
    "#!/bin/sh\necho mirror refuses >&2\nexit 1\n",
  );
  chmodSync(join(mirror, "hooks", "pre-receive"), 0o755);
  commitFile(t.primary, "mine.txt");
  git(t.primary, "push", "-q", t.remote, "jk:jk");
  git(t.primary, "remote", "set-url", "--push", "origin", mirror);
  const result = await t.turnEnd(wt);
  assert.match(result.report ?? "", /mirror refuses/);
  assert.match(result.report ?? "", /Branch: jk/);
});

test("a push by hand that leaves the tracking ref stale ends the hold", async () => {
  for (const commitBeforeSettling of [false, true]) {
    const t = setUp();
    const wt = t.worktree("task");
    commitFile(t.primary, "mine.txt");
    rejectAll(t);
    assert.match((await t.turnEnd(wt)).report ?? "", /refused by hook/);
    rmSync(join(t.remote, "hooks", "pre-receive"));
    git(t.primary, "push", "-q", t.remote, "jk:jk");
    if (commitBeforeSettling) commitFile(t.primary, "later.txt");
    assert.equal((await t.turnEnd(wt)).report, undefined);
    if (!commitBeforeSettling) {
      commitFile(t.primary, "later.txt");
      assert.equal((await t.turnEnd(wt)).report, undefined);
    }
    assert.equal(
      t.remoteHead("jk"),
      git(t.primary, "rev-parse", "HEAD"),
      String(commitBeforeSettling),
    );
  }
});

test("an index lock held by another process is not reported and a hook that mentions it is", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  writeFileSync(join(wt, "a.txt"), "a\n");
  const lock = resolve(wt, git(wt, "rev-parse", "--git-path", "index.lock"));
  writeFileSync(lock, "");
  assert.equal((await t.turnEnd(wt)).report, undefined);
  assert.equal(git(wt, "status", "--porcelain"), "?? a.txt");
  assert.equal(t.remoteHead("pi/task"), undefined);
  rmSync(lock);
  assert.equal((await t.turnEnd(wt)).report, undefined);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));

  const talky = setUp();
  const wt2 = talky.worktree("task");
  const hook = join(talky.primary, ".git", "hooks", "pre-commit");
  writeFileSync(hook, "#!/bin/sh\necho 'no index.lock here, but refused' >&2\nexit 1\n");
  chmodSync(hook, 0o755);
  writeFileSync(join(wt2, "b.txt"), "b\n");
  const result = await talky.turnEnd(wt2);
  assert.match(result.report ?? "", /commit failed/);
  assert.match(result.report ?? "", /refused/);
});

test("a hold stays while a second push destination refuses, even after the first accepted", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  const mirror = join(t.base, "mirror.git");
  git(t.base, "init", "-q", "--bare", "-b", "jk", mirror);
  writeFileSync(
    join(mirror, "hooks", "pre-receive"),
    "#!/bin/sh\necho mirror refuses >&2\nexit 1\n",
  );
  chmodSync(join(mirror, "hooks", "pre-receive"), 0o755);
  git(t.primary, "remote", "set-url", "--push", "origin", t.remote);
  git(t.primary, "remote", "set-url", "--add", "--push", "origin", mirror);
  commitFile(t.primary, "mine.txt");
  assert.match((await t.turnEnd(wt)).report ?? "", /mirror refuses/);
  const pushes = t.pushes().length;
  assert.equal((await t.turnEnd(wt)).report, undefined);
  commitFile(t.primary, "later.txt");
  assert.equal((await t.turnEnd(wt)).report, undefined);
  assert.equal(t.pushes().length, pushes, "the mirror is not retried before the user decides");
});

test("a hold ends and is reported again when another clone moved the remote after a push by hand", async () => {
  const t = setUp();
  const wt = t.worktree("task");
  commitFile(t.primary, "mine.txt");
  rejectAll(t);
  assert.match((await t.turnEnd(wt)).report ?? "", /refused by hook/);
  rmSync(join(t.remote, "hooks", "pre-receive"));
  git(t.primary, "push", "-q", t.remote, "jk:jk");
  const other = join(t.base, "other");
  git(t.base, "clone", "-q", t.remote, other);
  commitFile(other, "theirs.txt");
  git(other, "push", "-q", "origin", "jk");
  commitFile(t.primary, "later.txt");
  const pushes = t.pushes().length;
  const result = await t.turnEnd(wt);
  assert.ok(t.pushes().length > pushes, "the push is tried again");
  assert.match(result.report ?? "", /rejected/);
});

test("a merge that starts while gh runs is not committed", async () => {
  const t = setUp();
  commitFile(t.primary, "clash");
  git(t.primary, "push", "-q", "origin", "jk");
  git(t.primary, "branch", "other");
  const wt = t.worktree("task");
  writeFileSync(join(wt, "clash"), "mine\n");
  git(wt, "commit", "-q", "-am", "mine");
  git(t.primary, "push", "-q", "origin", "pi/task");
  git(t.primary, "checkout", "-q", "other");
  writeFileSync(join(t.primary, "clash"), "theirs\n");
  git(t.primary, "commit", "-q", "-am", "theirs");
  git(t.primary, "checkout", "-q", "jk");
  const theirs = git(t.primary, "rev-parse", "other");
  writeFileSync(join(wt, "loose.txt"), "l\n");
  t.setGh(`git -C '${wt}' cherry-pick --no-commit ${theirs} >/dev/null 2>&1`);
  const head = git(wt, "rev-parse", "HEAD");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(git(wt, "rev-parse", "HEAD"), head);
  assert.equal(t.remoteHead("pi/task"), head);
  assert.match(git(wt, "status", "--porcelain"), /clash/);
});

test("a primary checkout whose folder name contains a newline is still reached", async () => {
  const t = setUp({ primaryName: "pri\nmary" });
  const wt = t.worktree("task");
  writeFileSync(join(wt, "a.txt"), "a\n");
  const result = await t.turnEnd(wt);
  assert.equal(result.report, undefined);
  assert.equal(t.remoteHead("pi/task"), git(wt, "rev-parse", "HEAD"));
});
