import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Exec } from "../src/exec.ts";
import { turnEndPush } from "../src/turn-end-push.ts";

interface Repo {
  remotes: string[];
  branch: string;
  remoteConfig?: string;
  status: string;
  unpushed: number;
  upstream: boolean;
  mergeHead: boolean;
  prs: unknown[];
  commitError?: string;
  pushError?: boolean;
  remoteAtHead: boolean;
  headSha: string;
}

const repo = (over: Partial<Repo> = {}): Repo => ({
  remotes: ["origin"],
  branch: "pi/task",
  status: "",
  unpushed: 0,
  upstream: true,
  mergeHead: false,
  prs: [],
  remoteAtHead: false,
  headSha: "abc123",
  ...over,
});

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const bad = (stderr = "", code = 1) => ({ code, stdout: "", stderr });

/** A recording fake of git and gh over a table of repositories by folder. */
function world(repos: Record<string, Repo>) {
  const gitDir = realpathSync(mkdtempSync(join(tmpdir(), "turn-end-")));
  writeFileSync(join(gitDir, "MERGE_HEAD"), "x\n");
  const calls: string[] = [];
  const exec: Exec = async (cmd, rawArgs, options) => {
    let args = rawArgs;
    let dir = options.cwd;
    if (args[0] === "-C") {
      dir = args[1]!;
      args = args.slice(2);
    }
    calls.push(`${cmd} ${args.join(" ")}`);
    const r = repos[dir];
    if (cmd === "gh") return ok(JSON.stringify(r?.prs ?? []));
    if (!r) return bad("not a repo");
    const [sub, ...rest] = args;
    switch (sub) {
      case "rev-parse":
        if (rest.includes("--git-common-dir")) return ok(`${gitDir}\n`);
        if (rest[0] === "--git-path")
          return ok(
            rest[1] === "MERGE_HEAD" && r.mergeHead
              ? join(gitDir, "MERGE_HEAD")
              : join(gitDir, `no-${rest[1]}`),
          );
        if (rest.includes("@{u}")) return r.upstream ? ok("origin/x\n") : bad("no upstream");
        return ok(`${r.headSha}\n`);
      case "remote":
        return ok(r.remotes.join("\n"));
      case "config":
        return r.remoteConfig ? ok(`${r.remoteConfig}\n`) : bad();
      case "branch":
        return ok(`${r.branch}\n`);
      case "status":
        return ok(r.status);
      case "rev-list":
        return ok(`${r.unpushed}\n`);
      case "add":
        return ok();
      case "commit":
        if (r.commitError) return bad(r.commitError);
        r.status = "";
        r.unpushed += 1;
        return ok();
      case "push":
        if (r.pushError) return bad("! HEAD:refs/heads/x [rejected] (fetch first)");
        r.unpushed = 0;
        return ok();
      case "ls-remote":
        return ok(r.remoteAtHead ? `${r.headSha}\trefs/heads/x\n` : "");
      default:
        return bad(`unexpected git ${sub}`);
    }
  };
  return { exec, calls, gitDir };
}

const WT = "/fake/wt";
const PRIMARY = "/fake/primary";

async function run(
  repos: Record<string, Repo>,
  role = "implementer",
  exec?: ReturnType<typeof world>,
) {
  const w = exec ?? world(repos);
  const result = await turnEndPush({
    exec: w.exec,
    worktree: WT,
    primary: PRIMARY,
    role,
    title: "Implementer: ship",
    sessionId: "sess-1",
  });
  return { ...result, calls: w.calls, w };
}

const ran = (calls: string[], prefix: string) => calls.filter((c) => c.startsWith(prefix));

test("only the designer, implementer, babysitter and a thread with no role commit", async () => {
  for (const role of ["designer", "implementer", "babysitter", "thread", "lead", "reviewer"]) {
    const { calls } = await run(
      { [WT]: repo({ status: " M a\n" }), [PRIMARY]: repo({ branch: "jk" }) },
      role,
    );
    const commits = ran(calls, "git commit").length;
    const adds = ran(calls, "git add -A").length;
    const edits = role !== "lead" && role !== "reviewer";
    assert.equal(commits, edits ? 1 : 0, role);
    assert.equal(adds, edits ? 1 : 0, role);
  }
});

test("commits not on the remote are pushed", async () => {
  const { calls, report } = await run({
    [WT]: repo({ unpushed: 2 }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  const pushes = ran(calls, "git push");
  assert.deepEqual(pushes, ["git push --porcelain origin HEAD:refs/heads/pi/task"]);
  assert.equal(ran(calls, "git commit").length, 0);
  assert.equal(report, undefined);
});

test("nothing to push runs no commit, push or gh and reports nothing", async () => {
  const { calls, report } = await run({ [WT]: repo(), [PRIMARY]: repo({ branch: "jk" }) });
  assert.equal(
    ran(calls, "git commit").length + ran(calls, "git push").length + ran(calls, "gh").length,
    0,
  );
  assert.equal(report, undefined);
});

test("a repository with no remote is left alone", async () => {
  const { calls, report } = await run({
    [WT]: repo({ remotes: [], status: " M a\n", unpushed: 2 }),
    [PRIMARY]: repo({ remotes: [], branch: "jk", unpushed: 1 }),
  });
  assert.equal(ran(calls, "git commit").length + ran(calls, "git push").length, 0);
  assert.equal(report, undefined);
});

test("a checkout in the middle of a merge is left alone", async () => {
  const { calls, report } = await run({
    [WT]: repo({ mergeHead: true, status: " M a\n", unpushed: 1 }),
    [PRIMARY]: repo({ branch: "jk", mergeHead: true, unpushed: 1 }),
  });
  assert.equal(ran(calls, "git commit").length + ran(calls, "git push").length, 0);
  assert.equal(report, undefined);
});

test("a detached HEAD is never committed and is reported only when it holds unpushed commits", async () => {
  const clean = await run({
    [WT]: repo({ branch: "", status: " M a\n" }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  assert.equal(clean.report, undefined);
  assert.equal(ran(clean.calls, "git commit").length + ran(clean.calls, "git push").length, 0);
  const ahead = await run({
    [WT]: repo({ branch: "", unpushed: 1 }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  assert.match(ahead.report ?? "", /no branch is checked out/);
  assert.equal(ran(ahead.calls, "git commit").length + ran(ahead.calls, "git push").length, 0);
});

test("a primary checkout that is only behind is not pushed", async () => {
  const { calls, report } = await run({
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", unpushed: 0 }),
  });
  assert.equal(ran(calls, "git push").length, 0);
  assert.equal(report, undefined);
});

test("after a failed push the checkout is left alone until it is pushed by hand", async () => {
  const repos = { [WT]: repo(), [PRIMARY]: repo({ branch: "jk", unpushed: 1, pushError: true }) };
  const w = world(repos);
  const first = await run(repos, "lead", w);
  assert.match(first.report ?? "", /rejected/);
  assert.match(readFileSync(join(w.gitDir, "pi-lifecycle", "push-holds.json"), "utf8"), /jk/);
  const pushesBefore = ran(w.calls, "git push").length;

  repos[PRIMARY]!.unpushed = 2;
  const second = await run(repos, "lead", w);
  assert.equal(second.report, undefined);
  assert.equal(ran(w.calls, "git push").length, pushesBefore);

  repos[PRIMARY]!.unpushed = 0;
  const cleared = await run(repos, "lead", w);
  assert.equal(cleared.report, undefined);
  assert.equal(ran(w.calls, "git push").length, pushesBefore);

  repos[PRIMARY]!.unpushed = 1;
  repos[PRIMARY]!.pushError = false;
  const again = await run(repos, "lead", w);
  assert.equal(again.report, undefined);
  assert.equal(ran(w.calls, "git push").length, pushesBefore + 1);
});

test("a failed commit is reported and an index lock is not", async () => {
  const hook = await run({
    [WT]: repo({ status: " M a\n", commitError: "pre-commit hook failed" }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  assert.match(hook.report ?? "", /commit failed/);
  assert.match(hook.report ?? "", /pre-commit hook failed/);
  assert.equal(ran(hook.calls, "git push").length, 0);

  const lock = await run({
    [WT]: repo({
      status: " M a\n",
      commitError: "fatal: Unable to create '.git/index.lock': File exists.",
    }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  assert.equal(lock.report, undefined);
  assert.equal(ran(lock.calls, "git push").length, 0);
});

test("work on a branch whose pull request is merged is reported, not pushed", async () => {
  const { calls, report } = await run({
    [WT]: repo({ status: " M a\n", unpushed: 1, prs: [{ number: 9, state: "MERGED" }] }),
    [PRIMARY]: repo({ branch: "jk" }),
  });
  assert.match(report ?? "", /merged/);
  assert.match(report ?? "", /Nothing was pushed/);
  assert.equal(ran(calls, "git commit").length + ran(calls, "git push").length, 0);
});

test("a failed push whose branch is already at HEAD on the remote is not reported", async () => {
  const w = world({
    [WT]: repo(),
    [PRIMARY]: repo({ branch: "jk", unpushed: 1, pushError: true, remoteAtHead: true }),
  });
  const { report, w: ww } = await run({}, "lead", w);
  assert.equal(report, undefined);
  assert.equal(existsSync(join(ww.gitDir, "pi-lifecycle", "push-holds.json")), false);
});

test("no case runs a rebase, force push, reset, merge or discard", async () => {
  const scenarios: Array<{ repos: Record<string, Repo>; role?: string }> = [
    {
      repos: {
        [WT]: repo({ status: " M a\n", unpushed: 2 }),
        [PRIMARY]: repo({ branch: "jk", unpushed: 1 }),
      },
    },
    {
      repos: { [WT]: repo({ unpushed: 1, pushError: true }), [PRIMARY]: repo({ branch: "jk" }) },
      role: "lead",
    },
    { repos: { [WT]: repo({ branch: "", unpushed: 1 }), [PRIMARY]: repo({ branch: "jk" }) } },
    {
      repos: {
        [WT]: repo({ mergeHead: true, unpushed: 1 }),
        [PRIMARY]: repo({ branch: "jk", upstream: false, unpushed: 1 }),
      },
    },
    {
      repos: {
        [WT]: repo({ status: " M a\n", commitError: "x" }),
        [PRIMARY]: repo({ branch: "jk" }),
      },
    },
    {
      repos: {
        [WT]: repo({ unpushed: 1, prs: [{ number: 1, state: "CLOSED" }] }),
        [PRIMARY]: repo({ branch: "jk" }),
      },
    },
  ];
  const deny =
    /^git (rebase|reset|merge|pull|checkout|restore|clean|stash|fetch|branch -[dD])|^git push .*(--force|-f\b|--force-with-lease| \+)/;
  for (const s of scenarios) {
    const { calls } = await run(s.repos, s.role);
    for (const call of calls) assert.doesNotMatch(call, deny, call);
  }
});
