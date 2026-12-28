import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readState, writeState } from "../src/state.ts";
import { answerScript, graphqlAnswer, writeReplies } from "./support/checks.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type CommandHandler = (args: string, ctx: unknown) => Promise<void> | void;

const tick = () => new Promise((resolve) => setImmediate(resolve));

const pr = (checks: unknown[]) =>
  JSON.stringify({
    number: 21,
    url: "https://github.com/acme/widgets/pull/21",
    baseRefName: "jk",
    state: "OPEN",
    isDraft: false,
    mergeable: "MERGEABLE",
    statusCheckRollup: checks,
  });
const PENDING = pr([{ status: "IN_PROGRESS", conclusion: "" }]);
const FAILED = pr([{ status: "COMPLETED", conclusion: "FAILURE" }]);
const READY = pr([{ status: "COMPLETED", conclusion: "SUCCESS" }]);

async function setUp(options: {
  reply: string;
  workflow?: boolean;
  reviewLog?: string;
  ghScript?: (wt: string) => string;
}) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-check-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage: "monitor", taskName: "ship it" });
  if (options.reviewLog !== undefined)
    writeFileSync(
      join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
      options.reviewLog,
    );

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-check-gh-")));
  const ghLog = join(bin, "calls.log");
  writeReplies(bin, options.reply);
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho "$1 $2" >> "${ghLog}"\n${options.ghScript?.(wt) ?? ""}${answerScript(bin)}`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const commands = new Map<string, CommandHandler>();
  const sent: {
    customType?: string;
    content?: unknown;
    display?: boolean;
    triggerTurn?: boolean;
  }[] = [];
  const emitted: { channel: string; data: unknown }[] = [];
  let selects = 0;
  let name: string | undefined;
  const entries = [
    {
      type: "custom",
      customType: "lifecycle-role",
      data: { kind: "role", role: "lead", task: "ship it" },
    },
  ];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: () => () => {},
      emit: (channel: string, data: unknown) => {
        emitted.push({ channel, data });
      },
    },
    registerCommand: (command: string, o: { handler: CommandHandler }) => {
      commands.set(command, o.handler);
    },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    sendMessage: (
      message: { customType?: string; content?: unknown; display?: boolean },
      opts?: { triggerTurn?: boolean },
    ) => {
      sent.push({ ...message, triggerTurn: opts?.triggerTurn });
    },
    appendEntry: () => {},
    registerTool: () => {},
    registerFlag: () => {},
    getFlag: (flag: string) =>
      options.workflow && flag === "pi-gui-workflow-lead" ? "wf-1" : undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = (idle: boolean) => ({
    cwd: wt,
    hasUI: true,
    isIdle: () => idle,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
    ui: {
      select: () => {
        selects += 1;
        return new Promise<string | undefined>(() => {});
      },
      setStatus: () => {},
    },
  });
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx(true));
  await tick();
  const run = async (idle = true) => {
    const handler = commands.get("lifecycle-merge-check");
    assert.ok(handler, "the lifecycle-merge-check command is registered");
    await handler("", ctx(idle));
    await tick();
  };
  return {
    fire: async (event: string) => {
      for (const handler of handlers.get(event) ?? []) await handler({}, ctx(true));
    },
    run,
    wt,
    sent,
    emitted,
    selects: () => selects,
    sessionName: () => name,
    setReply: (json: string) => writeReplies(bin, json),
    ghCalls: () => existsSync(ghLog),
    restore: () => {
      process.env.PATH = oldPath;
    },
  };
}

test("the merge check command names an idle lead by the pull request's checks", async () => {
  const t = await setUp({ reply: PENDING });
  try {
    await t.run();
    assert.equal(t.sessionName(), "[CI] ship it");
    assert.equal(readState(t.wt)?.ciPending, true);
    assert.equal(readState(t.wt)?.mergeReady, false);
    assert.equal(t.selects(), 0);
    t.setReply(FAILED);
    await t.run();
    assert.equal(t.sessionName(), "[Merge] ship it");
    assert.equal(readState(t.wt)?.ciPending, false);
    assert.equal(readState(t.wt)?.mergeReady, false);
    assert.equal(t.selects(), 0);
  } finally {
    t.restore();
  }
});

test("the merge check command merges a ready workflow lead's pull request with no card", async () => {
  const t = await setUp({ reply: READY, workflow: true, reviewLog: "- [x] fixed\n" });
  try {
    await t.run();
    assert.equal(t.sessionName(), "[Ready] ship it");
    assert.equal(readState(t.wt)?.mergeReady, true);
    assert.equal(readState(t.wt)?.ciPending, false);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false });
    assert.deepEqual(
      t.emitted.filter((e) => e.channel === "pi-gui:merge-queue-join"),
      [
        {
          channel: "pi-gui:merge-queue-join",
          data: {
            sessionId: "s",
            pr: 21,
            url: "https://github.com/acme/widgets/pull/21",
            base: "jk",
          },
        },
      ],
    );
    assert.equal(t.sent.length, 1);
    assert.equal(t.sent[0]?.customType, "merge-queued");
    assert.equal(t.sent[0]?.display, true);
    assert.ok(!t.sent[0]?.triggerTurn);
    assert.match(String(t.sent[0]?.content), /PR #21/);
    assert.equal(t.selects(), 0);
  } finally {
    t.restore();
  }
});

test("the merge check command changes nothing when the task left monitor while gh ran", async () => {
  const t = await setUp({
    reply: READY,
    ghScript: (wt) =>
      `printf '%s' '{ "stage": "review", "taskName": "ship it" }' > "${join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "state.json")}"\n`,
  });
  try {
    await t.run();
    assert.deepEqual(readState(t.wt), { stage: "review", taskName: "ship it" });
    assert.equal(t.sessionName(), "[Review] ship it");
    assert.equal(t.selects(), 0);
    assert.equal(t.sent.length, 0);
  } finally {
    t.restore();
  }
});

test("a busy lead ignores the merge check command", async () => {
  const t = await setUp({ reply: READY });
  try {
    const before = readState(t.wt);
    const name = t.sessionName();
    await t.run(false);
    assert.equal(t.ghCalls(), false);
    assert.deepEqual(readState(t.wt), before);
    assert.equal(t.sessionName(), name);
    assert.equal(t.selects(), 0);
  } finally {
    t.restore();
  }
});

test("a slower merge check does not overwrite a newer settle", async () => {
  const t = await setUp({
    reply: PENDING,
    ghScript: (wt) => `if [ "$1" = api ] && mkdir "${wt}/first-check" 2>/dev/null; then
      touch "${wt}/captured"
      while [ ! -f "${wt}/release" ]; do sleep 0.05; done
      printf '%s' '${graphqlAnswer(PENDING)}'
      exit 0
    fi
`,
  });
  const command = t.run();
  const release = join(t.wt, "release");
  try {
    for (let i = 0; i < 100 && !existsSync(join(t.wt, "captured")); i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(existsSync(join(t.wt, "captured")));
    await t.fire("agent_start");
    t.setReply(READY);
    await t.fire("agent_settled");
    assert.equal(t.sessionName(), "[Ready] ship it");
    assert.equal(t.selects(), 1);
    writeFileSync(release, "");
    await command;
    assert.equal(t.sessionName(), "[Ready] ship it");
    assert.equal(readState(t.wt)?.mergeReady, true);
  } finally {
    writeFileSync(release, "");
    await command;
    t.restore();
  }
});

test("a dropped merge check keeps the new stage's merge marker", async () => {
  const after = {
    stage: "review",
    taskName: "ship it",
    mergeApproval: { pr: 21, archive: false },
  };
  const t = await setUp({
    reply: READY,
    ghScript: (wt) =>
      `printf '%s' '${JSON.stringify(after)}' > "${join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "state.json")}"\n`,
  });
  try {
    await t.run();
    assert.deepEqual(readState(t.wt), after);
  } finally {
    t.restore();
  }
});
