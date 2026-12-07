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
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { STAGES } from "../src/stages.ts";
import { writeState } from "../src/state.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

const ID = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...ID, ...args], { cwd, stdio: "pipe", encoding: "utf8" }).trim();
const temp = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), `${name}-`)));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Options {
  role?: string;
  stage?: string;
  parent?: string;
  openspec?: boolean;
  rejecting?: boolean;
}

/** A bare remote, a primary checkout, a task worktree and the lifecycle extension on a fake pi. */
async function setUp(options: Options = {}) {
  const { role, stage = "build", parent, openspec = true, rejecting = false } = options;
  const base = temp("lifecycle-push");
  const remote = join(base, "remote.git");
  const primary = join(base, "primary");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  mkdirSync(primary);
  git(primary, "init", "-q", "-b", "main");
  writeFileSync(join(primary, "README.md"), "x\n");
  git(primary, "add", ".");
  git(primary, "commit", "-q", "-m", "init");
  git(primary, "remote", "add", "origin", remote);
  git(primary, "push", "-q", "-u", "origin", "main");
  if (rejecting) {
    writeFileSync(
      join(remote, "hooks", "pre-receive"),
      "#!/bin/sh\necho refused by hook >&2\nexit 1\n",
    );
    chmodSync(join(remote, "hooks", "pre-receive"), 0o755);
  }
  const wt = join(base, "wt");
  git(primary, "worktree", "add", "-q", wt, "-b", "pi/ship");
  if (openspec) {
    mkdirSync(join(wt, "openspec"), { recursive: true });
    writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  }
  writeState(wt, { stage: stage as never, taskName: "ship it" });
  const bin = join(base, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho '[]'\n");
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const sent: Array<{ message: { content?: unknown; display?: boolean }; options: unknown }> = [];
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const entries = role
    ? [
        {
          type: "custom",
          customType: "lifecycle-role",
          data: { kind: "role", role, task: "ship it" },
        },
      ]
    : [];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      emit: (event: string, payload: unknown) => {
        emitted.push({ event, payload });
        return true;
      },
    },
    getSessionName: () => "Thread: ship it",
    setSessionName: () => {},
    sendMessage: (message: never, opts: unknown) => {
      sent.push({ message, options: opts });
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) => {
      tools.set(tool.name, tool);
    },
    registerFlag: () => {},
    getFlag: () => parent,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: true,
    sessionManager: { getEntries: () => entries, getSessionId: () => "sess-1" },
    ui: { select: () => new Promise(() => {}), setStatus: () => {} },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  const fire = async (event: string, payload: unknown = {}) => {
    const results: unknown[] = [];
    for (const handler of handlers.get(event) ?? []) results.push(await handler(payload, ctx));
    return results.find((r) => r !== undefined) as
      | {
          entries?: Array<{
            type?: string;
            customType?: string;
            content?: string;
            display?: boolean;
          }>;
          continue?: boolean;
        }
      | undefined;
  };
  await fire("session_start");
  const commit = (name = "a.txt") => {
    writeFileSync(join(wt, name), "a\n");
    git(wt, "add", ".");
    git(wt, "commit", "-q", "-m", name);
  };
  const remoteHead = () => {
    try {
      return git(base, "--git-dir", remote, "rev-parse", "refs/heads/pi/ship");
    } catch {
      return undefined;
    }
  };
  const done = () => {
    process.env.PATH = oldPath;
  };
  const call = async (name: string, params: unknown) => {
    const result = (await tools.get(name)!.execute("id", params, undefined, undefined, ctx)) as {
      content: { text: string }[];
    };
    return result.content[0]!.text;
  };
  const prompt = async () => {
    let out: { systemPrompt?: string } | undefined;
    for (const handler of handlers.get("before_agent_start") ?? [])
      out =
        ((await handler(
          { systemPrompt: "", messageType: "custom", prompt: "" },
          ctx,
        )) as typeof out) ?? out;
    return out?.systemPrompt ?? "";
  };
  const holdFile = join(primary, ".git", "pi-lifecycle", "push-holds.json");
  const writeHolds = (entries: Array<{ checkout: string; branch: string; worktree: string }>) => {
    mkdirSync(join(primary, ".git", "pi-lifecycle"), { recursive: true });
    writeFileSync(
      holdFile,
      JSON.stringify(
        Object.fromEntries(
          entries.map((e) => [
            `${e.checkout}\n${e.branch}`,
            {
              ...e,
              reason: "rejected by the remote",
              sessionId: "other-session",
              at: "2026-12-06T09:00:00.000Z",
            },
          ]),
        ),
      ),
    );
  };
  const holdsNow = () => (existsSync(holdFile) ? readFileSync(holdFile, "utf8") : "");
  return {
    call,
    prompt,
    holdFile,
    writeHolds,
    holdsNow,
    wt,
    primary,
    base,
    remote,
    fire,
    sent,
    emitted,
    commit,
    remoteHead,
    done,
  };
}

test("threads of every role in every stage push before they settle", async () => {
  for (const role of ["lead", "designer", "implementer", "reviewer", "babysitter", undefined]) {
    for (const stage of STAGES) {
      const t = await setUp({ role, stage });
      try {
        t.commit();
        const result = await t.fire("agent_before_settle", { entries: [] });
        assert.equal(result, undefined, `${role} ${stage}`);
        assert.equal(t.remoteHead(), git(t.wt, "rev-parse", "HEAD"), `${role} ${stage}`);
      } finally {
        t.done();
      }
    }
  }
});

test("a stopped run still pushes and starts no new turn", async () => {
  const ok = await setUp({ role: "lead" });
  try {
    ok.commit();
    await ok.fire("agent_settled", { aborted: true });
    for (let i = 0; i < 100 && !ok.remoteHead(); i += 1) await sleep(50);
    assert.equal(ok.remoteHead(), git(ok.wt, "rev-parse", "HEAD"));
    assert.deepEqual(ok.sent, []);
  } finally {
    ok.done();
  }
  const bad = await setUp({ role: "lead", rejecting: true });
  try {
    bad.commit();
    await bad.fire("agent_settled", { aborted: true });
    for (let i = 0; i < 100 && bad.sent.length === 0; i += 1) await sleep(50);
    assert.equal(bad.sent.length, 1);
    assert.equal(bad.sent[0]?.message.display, true);
    assert.match(String(bad.sent[0]?.message.content), /refused by hook/);
    assert.equal(
      (bad.sent[0]?.options as { triggerTurn?: boolean } | undefined)?.triggerTurn,
      undefined,
    );
  } finally {
    bad.done();
  }
});

test("a thread outside a lifecycle task commits and pushes nothing", async () => {
  const noSpec = await setUp({ role: "implementer", openspec: false });
  try {
    noSpec.commit();
    writeFileSync(join(noSpec.wt, "loose.txt"), "l\n");
    const result = await noSpec.fire("agent_before_settle", { entries: [] });
    await noSpec.fire("agent_settled", { aborted: false });
    await sleep(500);
    assert.equal(result, undefined);
    assert.equal(noSpec.remoteHead(), undefined);
    assert.equal(git(noSpec.wt, "status", "--porcelain"), "?? loose.txt");
    assert.deepEqual(noSpec.sent, []);
  } finally {
    noSpec.done();
  }
  const inPrimary = await setUp({ role: "lead" });
  try {
    mkdirSync(join(inPrimary.primary, "openspec"));
    writeFileSync(join(inPrimary.primary, "openspec", "config.yaml"), "schema: x\n");
    git(inPrimary.primary, "add", ".");
    git(inPrimary.primary, "commit", "-q", "-m", "ahead");
    writeFileSync(join(inPrimary.primary, "README.md"), "changed\n");
    writeFileSync(join(inPrimary.primary, "loose.txt"), "l\n");
    const handlers = new Map<string, Handler[]>();
    const sent: unknown[] = [];
    const emitted: unknown[] = [];
    const fakePi = {
      on: (event: string, handler: Handler) =>
        handlers.set(event, [...(handlers.get(event) ?? []), handler]),
      events: { emit: (...args: unknown[]) => emitted.push(args) },
      getSessionName: () => undefined,
      setSessionName: () => {},
      sendMessage: (...args: unknown[]) => sent.push(args),
      appendEntry: () => {},
      registerTool: () => {},
      registerFlag: () => {},
      getFlag: () => undefined,
      registerMcpServer: () => {},
      unregisterMcpServer: () => {},
    };
    const ctx = {
      cwd: inPrimary.primary,
      hasUI: true,
      sessionManager: { getEntries: () => [], getSessionId: () => "p" },
      ui: { select: () => new Promise(() => {}), setStatus: () => {} },
    };
    lifecycle(fakePi as never);
    for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
    const snapshot = () => ({
      head: git(inPrimary.primary, "rev-parse", "HEAD"),
      status: git(inPrimary.primary, "status", "--porcelain"),
      files: readFileSync(join(inPrimary.primary, "README.md"), "utf8"),
      remote: git(inPrimary.base, "--git-dir", inPrimary.remote, "rev-parse", "refs/heads/main"),
    });
    const before = snapshot();
    for (const handler of handlers.get("agent_before_settle") ?? [])
      assert.equal(await handler({ entries: [] }, ctx), undefined);
    for (const handler of handlers.get("agent_settled") ?? [])
      await handler({ aborted: false }, ctx);
    await sleep(500);
    assert.deepEqual(snapshot(), before);
    assert.deepEqual(sent, []);
    assert.deepEqual(emitted, []);
  } finally {
    inPrimary.done();
  }
});

test("a lead's failed push continues its run with the report and an ask_user instruction", async () => {
  const t = await setUp({ role: "lead", rejecting: true });
  try {
    t.commit();
    const result = await t.fire("agent_before_settle", { entries: [] });
    assert.equal(result?.continue, true);
    const message = result?.entries?.at(-1);
    assert.equal(message?.type, "custom_message");
    assert.equal(message?.customType, "lifecycle-push");
    assert.equal(message?.display, true);
    assert.match(message?.content ?? "", /refused by hook/);
    assert.match(message?.content ?? "", /ask_user/);
    assert.match(message?.content ?? "", /Retry, merge or discard nothing/);
    assert.deepEqual(
      t.emitted.filter((e) => e.event === "pi-gui:report-to-parent"),
      [],
    );
  } finally {
    t.done();
  }
});

test("a worker's failed push is sent to its lead and the worker does not continue", async () => {
  const t = await setUp({ role: "implementer", parent: "lead-session", rejecting: true });
  try {
    t.commit();
    const result = await t.fire("agent_before_settle", { entries: [] });
    assert.equal(result?.continue, undefined);
    const note = result?.entries?.at(-1);
    assert.equal(note?.type, "custom_message");
    assert.equal(note?.customType, "lifecycle-push");
    assert.equal(note?.display, true);
    assert.match(note?.content ?? "", /lead was told/);
    assert.match(note?.content ?? "", /Do not ask the user/);
    const reports = t.emitted.filter((e) => e.event === "pi-gui:report-to-parent");
    assert.equal(reports.length, 1);
    const payload = reports[0]?.payload as { sessionId: string; message: string };
    assert.equal(payload.sessionId, "sess-1");
    assert.match(payload.message, /refused by hook/);
  } finally {
    t.done();
  }
});

test("a standing hold adds no message and starts no turn", async () => {
  for (const parent of [undefined, "lead-session"]) {
    const t = await setUp({ role: parent ? "implementer" : "lead", parent, rejecting: true });
    try {
      t.commit();
      const first = await t.fire("agent_before_settle", { entries: [] });
      assert.ok(first?.entries?.length, "the failure is reported once");
      const hold = t.holdsNow();
      assert.match(hold, /pi\/ship/);
      const reports = t.emitted.length;
      const sentBefore = t.sent.length;

      await t.fire("agent_start");
      for (const role of ["first", "second"]) {
        const again = await t.fire("agent_before_settle", { entries: [] });
        assert.equal(again, undefined, `${role} settle`);
      }
      await t.fire("agent_start");
      await t.fire("agent_settled", { aborted: true });
      await sleep(400);
      assert.equal(t.sent.length, sentBefore);
      assert.equal(t.emitted.length, reports);
      assert.equal(t.holdsNow(), hold);
    } finally {
      t.done();
    }
  }
});

test("the lead clears a hold and the next turn end pushes the checkout again", async () => {
  const t = await setUp({ role: "lead", rejecting: true });
  try {
    t.commit();
    assert.ok((await t.fire("agent_before_settle", { entries: [] }))?.entries?.length);
    assert.equal(t.remoteHead(), undefined);
    const hold = Object.values(
      JSON.parse(t.holdsNow()) as Record<string, { checkout: string }>,
    )[0]!;
    rmSync(join(t.remote, "hooks", "pre-receive"));

    // While the hold stands the remote, which now accepts pushes, is left alone.
    assert.equal(await t.fire("agent_before_settle", { entries: [] }), undefined);
    assert.equal(t.remoteHead(), undefined);

    const said = await t.call("clear_push_hold", {
      checkout: hold.checkout,
      branch: "pi/ship",
      answer: "user asked to retry; the remote accepts pushes again",
    });
    assert.match(said, /is cleared/);
    assert.match(said, /user asked to retry/);
    assert.deepEqual(JSON.parse(t.holdsNow()), {});

    assert.equal(await t.fire("agent_before_settle", { entries: [] }), undefined);
    assert.equal(t.remoteHead(), git(t.wt, "rev-parse", "HEAD"));
  } finally {
    t.done();
  }
});

test("only the lead may clear a push hold", async () => {
  const roles: Array<string | undefined> = [
    "designer",
    "implementer",
    "reviewer",
    "babysitter",
    undefined,
  ];
  for (const role of [...roles, "outside"]) {
    const t = await setUp({
      ...(role && role !== "outside" ? { role } : {}),
      openspec: role !== "outside",
    });
    try {
      t.writeHolds([{ checkout: t.primary, branch: "main", worktree: t.wt }]);
      const before = t.holdsNow();
      const said = await t.call("clear_push_hold", {
        checkout: t.primary,
        branch: "main",
        answer: "the user said so",
      });
      assert.doesNotMatch(said, /is cleared/, String(role));
      assert.match(
        said,
        role === "outside" ? /lifecycle is not active/ : /Only the task lead/,
        String(role),
      );
      if (role === "designer" || role === "implementer") assert.match(said, /lead/, String(role));
      assert.equal(t.holdsNow(), before, String(role));
    } finally {
      t.done();
    }
  }
});

test("clearing an unknown hold or without an answer changes nothing", async () => {
  const t = await setUp({ role: "lead" });
  try {
    t.writeHolds([{ checkout: t.primary, branch: "main", worktree: t.wt }]);
    const before = t.holdsNow();
    const cases: Array<Record<string, unknown>> = [
      { checkout: t.primary, branch: "other", answer: "x" },
      { checkout: "/elsewhere", branch: "main", answer: "x" },
      { checkout: t.primary, branch: "main", answer: "" },
      { checkout: t.primary, branch: "main", answer: "   " },
      { checkout: t.primary, branch: "main" },
    ];
    for (const params of cases) {
      const said = await t.call("clear_push_hold", params);
      assert.match(said, /Nothing changed/, JSON.stringify(params));
      assert.ok(said.includes(`${t.primary}, branch main`), "it lists the holds that stand");
      assert.equal(t.holdsNow(), before, JSON.stringify(params));
    }
  } finally {
    t.done();
  }
});

test("the lead's Task state lists every push hold of the repository", async () => {
  const lead = await setUp({ role: "lead" });
  try {
    lead.writeHolds([
      { checkout: lead.wt, branch: "pi/ship", worktree: lead.wt },
      { checkout: lead.primary, branch: "main", worktree: "/somewhere/else-task" },
    ]);
    const prompt = await lead.prompt();
    assert.match(prompt, /- Push holds/);
    const lines = prompt.split("\n").filter((l) => l.includes("rejected by the remote"));
    assert.equal(lines.length, 2);
    const own = lines.find((l) => l.includes(`${lead.wt}, branch pi/ship`))!;
    assert.match(own, /reported 2026-12-06/);
    assert.match(own, /reported by this task/);
    const foreign = lines.find((l) => l.includes(`${lead.primary}, branch main`))!;
    assert.match(foreign, /reported by the task in \/somewhere\/else-task/);
    assert.match(prompt, /clear_push_hold/);

    writeFileSync(lead.holdFile, "{}");
    assert.match(await lead.prompt(), /- Push holds: none\./);
  } finally {
    lead.done();
  }

  const worker = await setUp({ role: "implementer", parent: "lead-session" });
  try {
    worker.writeHolds([{ checkout: worker.wt, branch: "pi/ship", worktree: worker.wt }]);
    assert.doesNotMatch(await worker.prompt(), /Push holds/);
  } finally {
    worker.done();
  }
});
