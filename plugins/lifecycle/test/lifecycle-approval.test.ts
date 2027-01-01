import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import lifecycle from "../extensions/lifecycle.ts";
import { checksTab, designSummary, designTabs } from "../src/ask.ts";
import { splitChecks } from "./support/scenario-checks.ts";
import { readState, writeState } from "../src/state.ts";

const fixtureChange = fileURLToPath(new URL("./fixtures/approval-change", import.meta.url));

async function approve(options: { spec?: string; lifecycleJson?: string } = {}) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-approval-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/tabs");
  mkdirSync(join(wt, "openspec", "changes"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: spec-driven\n");
  const dir = join(wt, "openspec", "changes", "greeting");
  cpSync(fixtureChange, dir, { recursive: true });
  if (options.spec !== undefined) {
    const split = splitChecks({ greeting: options.spec });
    writeFileSync(join(dir, "specs", "greeting", "spec.md"), split.specs.greeting!);
    writeFileSync(join(dir, "tasks.md"), split.tasks);
  }
  if (options.lifecycleJson !== undefined)
    writeFileSync(join(wt, "openspec", "lifecycle.json"), options.lifecycleJson);
  writeState(wt, { stage: "design", taskName: "Greeting", change: "greeting" });

  // openspec validate passes; the gate's model call is answered below.
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-openspec-")));
  writeFileSync(join(bin, "openspec"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "openspec"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: { on: () => () => {}, emit: () => true },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const asked: { title: string; message: string; options: { signal?: unknown; tabs?: unknown } }[] =
    [];
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
      ],
      getSessionId: () => "s",
    },
    modelRegistry: {
      find: () => ({ id: "gate" }),
      hasConfiguredAuth: () => true,
      complete: async () => ({ content: [{ type: "text", text: '{"pass":true,"failures":[]}' }] }),
    },
    ui: {
      confirm: async (title: string, message: string, options: { signal?: unknown }) => {
        asked.push({ title, message, options });
        return true;
      },
    },
  };

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    lifecycle(fakePi as never);
    for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
    const signal = new AbortController().signal;
    await tools.get("set_stage")?.execute("call", { stage: "build" }, signal, undefined, ctx);
  } finally {
    process.env.PATH = oldPath;
  }

  return { asked, wt, dir };
}

test("set_stage asks to approve the design with the change as tabs", async () => {
  const { asked, wt, dir } = await approve();
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.title, "Approve design: Greeting");
  assert.equal(asked[0]?.message, designSummary(dir, "greeting"));
  assert.deepEqual(asked[0]?.options.tabs, [checksTab(dir, []), ...designTabs(dir)]);
  assert.ok(asked[0]?.options.signal instanceof AbortSignal);
  assert.equal(readState(wt)?.stage, "build");
});

test("the approval card lists the project's and the designer's expensive checks first", async () => {
  const scenario = (name: string, command: string, takes: string, extra = "") =>
    `#### Scenario: ${name}\n\n- **WHEN** x\n- **THEN** y\n- **Verified by:** \`${command}\`\n- **Takes:** ${takes}\n${extra}\n`;
  const spec = `## ADDED Requirements\n\n### Requirement: Greeting\n\nThe system SHALL greet.\n\n${scenario("Full UI", "pnpm run-ui-suite", "about 8 min")}${scenario("Pixels", "node c.mjs", "about 5 s", "- **Expensive:** compares screenshots pixel by pixel\n")}${scenario("Cheap", "node d.mjs", "about 2 s")}`;
  const { asked } = await approve({
    spec,
    lifecycleJson: '{"base": "main", "expensiveChecks": ["run-ui-suite"]}',
  });
  assert.equal(asked.length, 1);
  const message = asked[0]!.message;
  assert.ok(message.startsWith("**Expensive checks**"));
  const end = message.indexOf("Confirming also approves these expensive checks.");
  assert.ok(end > 0);
  const section = message.slice(0, end);
  assert.match(
    section,
    /Full UI: about 8 minutes\. The project lists checks that contain `run-ui-suite` as expensive\.\s+`pnpm run-ui-suite`/,
  );
  assert.match(
    section,
    /Pixels: under a minute\. compares screenshots pixel by pixel\s+`node c\.mjs`/,
  );
  assert.ok(!section.includes("Cheap"));
  assert.ok(
    message
      .slice(end)
      .startsWith(
        "Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming.",
      ),
  );
  const checks = message.indexOf(
    "**Checks:** 3 checks, about 8 minutes for one pass, 2 of them expensive.",
  );
  assert.ok(checks > end && checks < message.indexOf("**Acceptance criteria**"));
});
