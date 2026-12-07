import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Exec } from "../src/exec.ts";
import { turnEndPush } from "../src/turn-end-push.ts";

interface Repo {
  remotes: string[];
  branch: string;
  remoteConfig?: string;
  /** Porcelain lines `git status` prints. */
  dirty: string[];
  /** Commits of the checked-out branch, oldest first; HEAD is the last. */
  commits: string[];
  /** The commits the remote-tracking ref has. */
  tracking: string[];
  upstream: boolean;
  unmerged: string;
  prs: unknown[];
  commitError?: string;
  pushError: boolean;
  /** `rev-list` fails with this exit code. */
  revListError?: number;
  /** Push destinations and the commit each has for the branch (null: no branch). */
  destinations: Record<string, string | null>;
  /** A tag at the same commit whose name ends in refs/heads/<branch>. */
  decoyTag: boolean;
  /** Pairs "a>b" meaning commit a is an ancestor of commit b. */
  ancestors: string[];
  /** Commits a destination has that this repository does not have (`merge-base` exits 128). */
  unknownObjects: string[];
  /** Runs when a push is attempted, before it succeeds or fails. */
  onPush?: (r: Repo) => void;
  detached: boolean;
}

const repo = (over: Partial<Repo> = {}): Repo => ({
  remotes: ["origin"],
  branch: "pi/task",
  dirty: [],
  commits: ["c1"],
  tracking: ["c1"],
  upstream: true,
  unmerged: "",
  prs: [],
  pushError: false,
  destinations: { "git@example.invalid:o/r.git": "c1" },
  decoyTag: false,
  ancestors: [],
  unknownObjects: [],
  detached: false,
  ...over,
});

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const bad = (stderr = "", code = 1) => ({ code, stdout: "", stderr });
const URL = "git@example.invalid:o/r.git";

const everyCall: string[] = [];

const WT = "/fake/wt";
const WT2 = "/fake/wt2";
const PRIMARY = "/fake/primary";

/** A recording fake of git and gh that keeps each repository's commits, remote and index state. */
function world(repos: Record<string, Repo>) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "turn-end-")));
  const gitDir = join(base, "common");
  mkdirSync(gitDir);
  const calls: string[] = [];
  const tagOf = (dir: string) => dir.replaceAll("/", "_");
  const mark = (dir: string, name: string) =>
    mkdirSync(join(gitDir, tagOf(dir), name), { recursive: true });
  const unmark = (dir: string, name: string) =>
    rmSync(join(gitDir, tagOf(dir), name), { recursive: true, force: true });
  let commitCount = 100;
  const exec: Exec = async (cmd, rawArgs, options) => {
    const dir = options.cwd;
    const args = rawArgs[0] === "-C" ? rawArgs.slice(2) : rawArgs;
    const line = `${cmd} ${args.join(" ")}`;
    calls.push(line);
    everyCall.push(line);
    const r = repos[dir];
    if (cmd === "gh") return ok(JSON.stringify(r?.prs ?? []));
    if (!r) return bad("not a repo");
    const [sub, ...rest] = args;
    const head = r.commits.at(-1) ?? "";
    switch (sub) {
      case "rev-parse":
        if (rest.includes("--git-dir")) return ok(`${join(gitDir, "wt", tagOf(dir))}\n`);
        if (rest.includes("--git-common-dir")) return ok(`${gitDir}\n`);
        if (rest[0] === "--git-path") return ok(join(gitDir, tagOf(dir), rest[1]!));
        if (rest.includes("--symbolic-full-name"))
          return r.upstream ? ok("origin/x\n") : bad("no upstream");
        return ok(`${head}\n`);
      case "remote":
        if (rest[0] === "get-url") return ok(Object.keys(r.destinations).join("\n"));
        return ok(r.remotes.join("\n"));
      case "config":
        return r.remoteConfig ? ok(`${r.remoteConfig}\n`) : bad();
      case "branch":
        return ok(r.detached ? "\n" : `${r.branch}\n`);
      case "ls-files":
        return ok(r.unmerged);
      case "status":
        return ok(r.dirty.join("\n"));
      case "rev-list": {
        if (r.revListError) return bad("fatal: bad object", r.revListError);
        // `rev-list --count <positive> --not <negative>`: the commits in the first and not the second.
        const notAt = rest.indexOf("--not");
        const positive = rest.slice(1, notAt);
        const negative = rest.slice(notAt + 1);
        const set = (names: string[]) =>
          names.some((n) => n.startsWith("--remotes")) ? r.tracking : r.commits;
        const exclude = set(negative);
        const count = set(positive).filter((c) => !exclude.includes(c)).length;
        return ok(`${count}\n`);
      }
      case "add":
        return ok();
      case "commit":
        if (r.commitError) return bad(r.commitError);
        r.dirty = [];
        r.commits.push(`c${(commitCount += 1)}`);
        return ok();
      case "push": {
        const spec = args.slice(args.indexOf("--") + 1);
        assert.equal(spec.length, 2, line);
        assert.equal(spec[1], `refs/heads/${r.branch}:refs/heads/${r.branch}`, line);
        r.onPush?.(r);
        if (r.pushError) return bad("! refs/heads/x:refs/heads/x [rejected] (fetch first)");
        r.tracking = [...r.commits];
        return ok();
      }
      case "ls-remote": {
        const url = rest[rest.indexOf("--") + 1]!;
        const sha = r.destinations[url];
        const lines: string[] = [];
        if (r.decoyTag) lines.push(`${head}\trefs/tags/v/refs/heads/${r.branch}`);
        if (sha) lines.push(`${sha}\trefs/heads/${r.branch}`);
        return ok(lines.join("\n"));
      }
      case "merge-base": {
        const [, older, newer] = rest;
        if (newer === "HEAD" || newer!.startsWith("refs/heads/"))
          return r.commits.includes(older!) ? ok() : bad("", 1);
        if (r.unknownObjects.includes(newer!)) return bad("fatal: Not a valid commit name", 128);
        return r.ancestors.includes(`${older}>${newer}`) ? ok() : bad("", 1);
      }
      default:
        return bad(`unexpected git ${sub}`);
    }
  };
  return {
    exec,
    calls,
    gitDir,
    mark,
    unmark,
    holdFile: join(gitDir, "pi-lifecycle", "push-holds.json"),
  };
}

type World = ReturnType<typeof world>;

async function run(w: World, role = "implementer", worktree = WT, sessionId = "sess-1") {
  const result = await turnEndPush({
    exec: w.exec,
    worktree,
    primary: PRIMARY,
    role,
    title: "Build the thing",
    sessionId,
  });
  return { ...result, calls: w.calls };
}

const ran = (calls: string[], prefix: string) => calls.filter((c) => c.startsWith(prefix));
const mutating = (calls: string[]) =>
  ran(calls, "git commit").length + ran(calls, "git push").length;
const PUSH = "git push --porcelain -- origin refs/heads/pi/task:refs/heads/pi/task";

const cases: Record<string, () => Promise<void>> = {};
const defineCase = (name: string, body: () => Promise<void>) => {
  cases[name] = body;
  test(name, body);
};

defineCase(
  "only the designer, implementer, babysitter and a thread with no role commit",
  async () => {
    for (const role of ["designer", "implementer", "babysitter", "thread", "lead", "reviewer"]) {
      const repos = { [WT]: repo({ dirty: [" M a"] }), [PRIMARY]: repo({ branch: "jk" }) };
      const w = world(repos);
      const { calls } = await run(w, role);
      const edits = role !== "lead" && role !== "reviewer";
      assert.equal(ran(calls, "git commit").length, edits ? 1 : 0, role);
      assert.equal(ran(calls, "git add -A").length, edits ? 1 : 0, role);
      assert.equal(ran(calls, "git push").length, edits ? 1 : 0, role);
      assert.deepEqual(repos[WT]!.dirty, edits ? [] : [" M a"], role);
    }
  },
);

defineCase("commits not on the remote are pushed", async () => {
  const w = world({
    [WT]: repo({ commits: ["c1", "c2", "c3"], tracking: ["c1"] }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  const { calls, report } = await run(w);
  assert.deepEqual(ran(calls, "git push"), [PUSH]);
  assert.equal(ran(calls, "git commit").length, 0);
  assert.equal(report, undefined);
});

defineCase("nothing to push runs no commit, push or gh and reports nothing", async () => {
  const w = world({ [WT]: repo(), [PRIMARY]: repo({ branch: "jk" }) });
  const { calls, report } = await run(w);
  assert.equal(
    ran(calls, "git commit").length + ran(calls, "git push").length + ran(calls, "gh").length,
    0,
  );
  assert.equal(ran(calls, "git add").length, 0);
  assert.equal(report, undefined);
});

defineCase("a repository with no remote is left alone", async () => {
  const w = world({
    [WT]: repo({ remotes: [], dirty: [" M a"], commits: ["c1", "c2"] }),
    [PRIMARY]: repo({ remotes: [], branch: "jk", commits: ["c1", "c2"] }),
  });
  const { calls, report } = await run(w);
  assert.equal(mutating(calls), 0);
  assert.equal(report, undefined);
});

defineCase("a checkout in the middle of a merge is left alone", async () => {
  const states = [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "REBASE_HEAD",
    "sequencer",
    "rebase-merge",
    "rebase-apply",
    "unmerged",
  ];
  for (const state of states) {
    for (const where of [WT, PRIMARY]) {
      const repos = {
        [WT]: repo({ dirty: [" M a"], commits: ["c1", "c2"] }),
        [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"] }),
      };
      const w = world(repos);
      const marker = (on: boolean) => {
        if (state === "unmerged") repos[where]!.unmerged = on ? "100644 abc 1\tclash\n" : "";
        else if (on) w.mark(where, state);
        else w.unmark(where, state);
      };
      marker(true);
      const held = await run(w);
      assert.equal(held.report, undefined, `${state} ${where}`);
      const blocked = where === WT ? ["git commit", "git add"] : [];
      for (const prefix of blocked)
        assert.equal(ran(held.calls, prefix).length, 0, `${state} ${where}`);
      assert.equal(
        ran(held.calls, "git push").length,
        1,
        `${state} ${where}: other checkout still pushes`,
      );
      // The checkout that is mid-operation was not touched: its commits are still not on the remote.
      assert.equal(repos[where]!.tracking.length, 1, `${state} ${where} not pushed`);
      assert.equal(
        repos[where]!.dirty.length,
        where === WT ? 1 : 0,
        `${state} ${where} not committed`,
      );
      // Once the operation is over, the next turn end handles it.
      marker(false);
      const after = await run(w);
      assert.equal(after.report, undefined, `${state} ${where}`);
      assert.deepEqual(
        repos[where]!.tracking,
        repos[where]!.commits,
        `${state} ${where} pushed later`,
      );
      assert.deepEqual(repos[where]!.dirty, [], `${state} ${where} committed later`);
    }
  }
});

defineCase(
  "a detached HEAD is never committed and is reported only when it holds unpushed commits",
  async () => {
    const clean = await run(
      world({
        [WT]: repo({ detached: true, dirty: [" M a"] }),
        [PRIMARY]: repo({ branch: "jk" }),
      }),
    );
    assert.equal(clean.report, undefined);
    assert.equal(mutating(clean.calls) + ran(clean.calls, "git add").length, 0);
    const ahead = await run(
      world({
        [WT]: repo({ detached: true, commits: ["c1", "c2"] }),
        [PRIMARY]: repo({ branch: "jk" }),
      }),
    );
    assert.match(ahead.report ?? "", /no branch is checked out/);
    assert.equal(mutating(ahead.calls), 0);
  },
);

defineCase("a primary checkout that is only behind is not pushed", async () => {
  const w = world({
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", commits: ["c1"], tracking: ["c1", "c2", "c3"] }),
  });
  const { calls, report } = await run(w);
  assert.equal(ran(calls, "git push").length, 0);
  assert.equal(report, undefined);
});

defineCase(
  "after a failed push the checkout is left alone until it is pushed by hand",
  async () => {
    // The primary checkout is rejected; a thread of another task and a lead respect the hold.
    const repos = {
      [WT]: repo(),
      [WT2]: repo({ branch: "pi/other" }),
      [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"], pushError: true }),
    };
    const w = world(repos);
    const first = await run(w);
    assert.match(first.report ?? "", /rejected/);
    assert.match(readFileSync(w.holdFile, "utf8"), /jk/);
    const pushes = () => ran(w.calls, "git push").length;
    const before = pushes();
    repos[PRIMARY]!.commits.push("c3");
    for (const [role, wt, id] of [
      ["lead", WT, "sess-1"],
      ["implementer", WT2, "sess-2"],
      ["reviewer", WT, "sess-3"],
    ] as const) {
      const later = await run(w, role, wt, id);
      assert.equal(later.report, undefined, role);
    }
    assert.equal(pushes(), before, "no further push for the held checkout");

    // Pushed by hand: the remote has the work, so the next turn end clears the hold and pushes.
    repos[PRIMARY]!.tracking = [...repos[PRIMARY]!.commits];
    repos[PRIMARY]!.destinations = { [URL]: "c3" };
    repos[PRIMARY]!.pushError = false;
    assert.equal((await run(w)).report, undefined);
    assert.equal(readFileSync(w.holdFile, "utf8").includes("jk"), false, "hold cleared");
    repos[PRIMARY]!.commits.push("c4");
    assert.equal((await run(w)).report, undefined);
    assert.equal(pushes(), before + 1);
    assert.deepEqual(repos[PRIMARY]!.tracking, repos[PRIMARY]!.commits);
    await heldWorktreeStaysAlone();
  },
);

async function heldWorktreeStaysAlone() {
  const repos = {
    [WT]: repo({ dirty: [" M a"], commitError: "pre-commit hook failed" }),
    [PRIMARY]: repo({ branch: "jk" }),
  };
  const w = world(repos);
  const first = await run(w);
  assert.match(first.report ?? "", /commit failed/);
  const attempts = () => ran(w.calls, "git commit").length;
  assert.equal(attempts(), 1);
  // A lead's turn end sees uncommitted changes: the hold must stay.
  assert.equal((await run(w, "lead", WT, "sess-lead")).report, undefined);
  repos[WT]!.commitError = undefined;
  // An implementer of the same task, with another session, does not retry the commit.
  assert.equal((await run(w, "implementer", WT, "sess-other")).report, undefined);
  assert.equal(attempts(), 1);
  assert.deepEqual(repos[WT]!.dirty, [" M a"]);
  // Once the work is committed by hand and on the remote, the hold ends by itself.
  repos[WT]!.dirty = [];
  repos[WT]!.tracking = [...repos[WT]!.commits];
  await run(w);
  repos[WT]!.dirty = [" M b"];
  await run(w);
  assert.equal(attempts(), 2);
}

defineCase("a push done by hand that leaves the tracking ref stale ends the hold", async () => {
  const repos = {
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"], pushError: true }),
  };
  const w = world(repos);
  assert.match((await run(w)).report ?? "", /rejected/);
  // Pushed by URL: the remote has c2, but the remote-tracking ref still lacks it.
  repos[PRIMARY]!.destinations = { [URL]: "c2" };
  repos[PRIMARY]!.pushError = false;
  assert.equal((await run(w)).report, undefined);
  assert.equal(readFileSync(w.holdFile, "utf8").includes("jk"), false);
  repos[PRIMARY]!.commits.push("c3");
  assert.equal((await run(w)).report, undefined);
  assert.equal(repos[PRIMARY]!.tracking.at(-1), "c3");

  // A new commit made before the next turn end: the remote has the held commit, an ancestor.
  const again = {
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"], pushError: true }),
  };
  const w2 = world(again);
  assert.match((await run(w2)).report ?? "", /rejected/);
  again[PRIMARY]!.commits.push("c3");
  again[PRIMARY]!.destinations = { [URL]: "c2" };
  again[PRIMARY]!.ancestors = ["c2>c2"];
  again[PRIMARY]!.pushError = false;
  assert.equal((await run(w2)).report, undefined);
  assert.equal(again[PRIMARY]!.tracking.at(-1), "c3");
});

defineCase("a failed commit is reported and an index lock is not", async () => {
  const repos = {
    [WT]: repo({ dirty: [" M a"], commitError: "pre-commit hook failed" }),
    [PRIMARY]: repo({ branch: "jk" }),
  };
  const hook = await run(world(repos));
  assert.match(hook.report ?? "", /commit failed/);
  assert.match(hook.report ?? "", /pre-commit hook failed/);
  assert.equal(ran(hook.calls, "git push").length, 0);
  assert.deepEqual(repos[WT]!.dirty, [" M a"]);

  // A hook that only talks about index.lock is an ordinary failure.
  const talky = await run(
    world({
      [WT]: repo({
        dirty: [" M a"],
        commitError: "hook: cleaned up index.lock first, then refused",
      }),
      [PRIMARY]: repo({ branch: "jk" }),
    }),
  );
  assert.match(talky.report ?? "", /commit failed/);

  // Another process holds the lock: nothing is reported or held, and the next turn end commits.
  const locked = {
    [WT]: repo({
      dirty: [" M a"],
      commitError: "fatal: Unable to create '/r/.git/worktrees/x/index.lock': File exists.",
    }),
    [PRIMARY]: repo({ branch: "jk" }),
  };
  const w = world(locked);
  const lock = await run(w);
  assert.equal(lock.report, undefined);
  assert.equal(ran(lock.calls, "git push").length, 0);
  assert.deepEqual(locked[WT]!.dirty, [" M a"]);
  assert.equal(existsSync(w.holdFile), false);
  locked[WT]!.commitError = undefined;
  assert.equal((await run(w)).report, undefined);
  assert.deepEqual(locked[WT]!.dirty, []);
  assert.deepEqual(locked[WT]!.tracking, locked[WT]!.commits);
});

defineCase("work on a branch whose pull request is merged is reported, not pushed", async () => {
  const repos = {
    [WT]: repo({ dirty: [" M a"], commits: ["c1", "c2"], prs: [{ number: 9, state: "MERGED" }] }),
    [PRIMARY]: repo({ branch: "jk" }),
  };
  const { calls, report } = await run(world(repos));
  assert.match(report ?? "", /merged/);
  assert.match(report ?? "", /Nothing was pushed/);
  assert.equal(mutating(calls) + ran(calls, "git add").length, 0);
  assert.deepEqual(repos[WT]!.dirty, [" M a"]);
});

defineCase(
  "a failed push whose branch is already at HEAD on the remote is not reported",
  async () => {
    const w = world({
      [WT]: repo(),
      [PRIMARY]: repo({
        branch: "jk",
        commits: ["c1", "c2"],
        pushError: true,
        destinations: { [URL]: "c2" },
      }),
    });
    const { report } = await run(w);
    assert.equal(report, undefined);
    assert.equal(existsSync(w.holdFile), false);
  },
);

defineCase(
  "a failed push is reported when only another ref, another push URL or no branch has the commit",
  async () => {
    const wrong: Array<Partial<Repo>> = [
      { destinations: { [URL]: null }, decoyTag: true },
      { destinations: { [URL]: "c2", "git@example.invalid:o/mirror.git": null } },
      { destinations: { [URL]: "c1" } },
    ];
    for (const over of wrong) {
      const w = world({
        [WT]: repo(),
        [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"], pushError: true, ...over }),
      });
      const { report } = await run(w);
      assert.match(report ?? "", /rejected/, JSON.stringify(over));
      assert.ok(existsSync(w.holdFile));
    }
  },
);

defineCase("a failed scan is reported, not read as nothing to push", async () => {
  const repos = {
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"], revListError: 128 }),
  };
  const w = world(repos);
  const first = await run(w);
  assert.match(first.report ?? "", /could not read the repository state/);
  assert.match(first.report ?? "", /git rev-list exited with code 128: fatal: bad object/);
  // A held checkout whose scan fails keeps its hold and is not told again.
  const second = await run(w);
  assert.equal(second.report, undefined);
  assert.match(readFileSync(w.holdFile, "utf8"), /jk/);
});

defineCase(
  "a hold that cannot be saved still reports and the other checkout is handled",
  async () => {
    const repos = {
      [WT]: repo({ dirty: [" M a"], commitError: "pre-commit hook failed" }),
      [PRIMARY]: repo({ branch: "jk", commits: ["c1", "c2"] }),
    };
    const w = world(repos);
    // A file where the hold folder must be makes every hold write fail.
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(w.gitDir, "pi-lifecycle"), "not a folder");
    const { report } = await run(w);
    assert.match(report ?? "", /commit failed/);
    assert.match(report ?? "", /pre-commit hook failed/);
    assert.match(report ?? "", /hold could not be saved/);
    assert.deepEqual(repos[PRIMARY]!.tracking, repos[PRIMARY]!.commits);
  },
);

defineCase("the push source is the branch itself and the remote name follows --", async () => {
  const w = world({
    [WT]: repo({ commits: ["c1", "c2"], upstream: false, remoteConfig: "--dry-run" }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  const { calls } = await run(w);
  assert.deepEqual(ran(calls, "git push"), [
    "git push --porcelain -u -- --dry-run refs/heads/pi/task:refs/heads/pi/task",
  ]);
});

defineCase("a linked worktree is required before anything is committed", async () => {
  // In a primary checkout the git directory and the common directory are the same.
  const repos = {
    [WT]: repo({ dirty: [" M a"], commits: ["c1", "c2"] }),
    [PRIMARY]: repo({ branch: "jk" }),
  };
  const w = world(repos);
  const exec: Exec = async (cmd, args, options) =>
    args.includes("--git-dir") ? ok(`${w.gitDir}\n`) : w.exec(cmd, args, options);
  const result = await turnEndPush({
    exec,
    worktree: WT,
    primary: PRIMARY,
    role: "implementer",
    title: "t",
    sessionId: "s",
  });
  assert.deepEqual(result, {});
  assert.equal(mutating(w.calls) + ran(w.calls, "git add").length, 0);
});

defineCase(
  "a held push whose remote moved to a commit unknown here is tried and reported again",
  async () => {
    const repos = {
      [WT]: repo(),
      [PRIMARY]: repo({
        branch: "jk",
        commits: ["c1", "c2"],
        pushError: true,
        destinations: { [URL]: "zz" },
        unknownObjects: ["zz", "yy"],
      }),
    };
    const w = world(repos);
    assert.match((await run(w)).report ?? "", /rejected/);
    const pushes = () => ran(w.calls, "git push").length;
    const before = pushes();
    // Nothing changed on the remote: the lead was told, so nothing is tried or said again.
    repos[PRIMARY]!.commits.push("c3");
    assert.equal((await run(w)).report, undefined);
    assert.equal(pushes(), before);
    // Another clone pushed after the report: the hold ends, the push is tried and refused again.
    repos[PRIMARY]!.destinations = { [URL]: "yy" };
    const again = await run(w);
    assert.equal(pushes(), before + 1);
    assert.match(again.report ?? "", /rejected/);
  },
);

defineCase(
  "a hold stays while any push destination lacks the work, even if the tracking ref has it",
  async () => {
    const MIRROR = "git@example.invalid:o/mirror.git";
    const repos = {
      [WT]: repo(),
      [PRIMARY]: repo({
        branch: "jk",
        commits: ["c1", "c2"],
        pushError: true,
        destinations: { [URL]: "c2", [MIRROR]: null },
        onPush: (r) => {
          r.tracking = [...r.commits];
        },
      }),
    };
    const w = world(repos);
    assert.match((await run(w)).report ?? "", /rejected/);
    const pushes = () => ran(w.calls, "git push").length;
    const before = pushes();
    assert.equal((await run(w)).report, undefined);
    repos[PRIMARY]!.commits.push("c3");
    assert.equal((await run(w)).report, undefined);
    assert.equal(pushes(), before, "the mirror is not retried before the user decides");
    // Once the mirror has the work, the hold ends.
    repos[PRIMARY]!.destinations = { [URL]: "c3", [MIRROR]: "c3" };
    repos[PRIMARY]!.pushError = false;
    assert.equal((await run(w)).report, undefined);
    assert.equal(readFileSync(w.holdFile, "utf8").includes("jk"), false);
  },
);

defineCase("a failed push is reported when the branch moved while pushing", async () => {
  const w = world({
    [WT]: repo(),
    [PRIMARY]: repo({
      branch: "jk",
      commits: ["c1", "c2"],
      pushError: true,
      destinations: { [URL]: "c2" },
      onPush: (r) => {
        r.commits.push("c9");
      },
    }),
  });
  const { report } = await run(w);
  assert.match(report ?? "", /rejected/);
  assert.ok(existsSync(w.holdFile));
});

test("no case runs a rebase, force push, reset, merge or discard", async () => {
  everyCall.length = 0;
  for (const [name, body] of Object.entries(cases)) {
    await body().catch((error: unknown) => {
      throw new Error(`case "${name}" failed: ${String(error)}`);
    });
  }
  assert.ok(ran(everyCall, "git push").length >= 10, "the cases push");
  assert.ok(ran(everyCall, "git commit").length >= 5, "the cases commit");
  assert.ok(ran(everyCall, "git merge-base").length >= 1, "the cases check ancestry");
  const deny =
    /^git (rebase|reset|merge |pull|checkout|restore|clean|stash|fetch|cherry-pick|revert|branch -[dD]|worktree|gc|rm\b)|^git push .*(--force|--force-with-lease| -f\b| \+)/;
  for (const call of everyCall) assert.doesNotMatch(call, deny, call);
});
