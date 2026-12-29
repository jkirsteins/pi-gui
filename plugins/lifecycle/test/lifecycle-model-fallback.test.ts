import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";

const PRIMARY = "openai-codex/gpt-6.2-sol";
const OPUS = "claude-bridge/claude-opus-5-6";

async function start(brief: string, opts: { unknown?: string[]; refused?: string[] }) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-fb-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");

  const handlers = new Map<string, (event: unknown, ctx: unknown) => Promise<unknown>>();
  let name: string | undefined;
  const models: string[] = [];
  const efforts: unknown[] = [];
  const saved: { customType?: string; data?: unknown }[] = [];
  const messages: { customType?: string; content?: unknown; display?: boolean }[] = [];
  const entries: unknown[] = [{ type: "message", message: { role: "user", content: brief } }];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown>) =>
      handlers.set(event, handler),
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    setModel: async (model: { provider: string; id: string }) => {
      const key = `${model.provider}/${model.id}`;
      models.push(key);
      return !(opts.refused ?? []).includes(key);
    },
    setThinkingLevel: (level: unknown) => efforts.push(level),
    sendMessage: (message: { customType?: string; content?: unknown; display?: boolean }) =>
      messages.push(message),
    appendEntry: (customType: string, data: unknown) => saved.push({ customType, data }),
    registerTool: () => {},
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    events: { on: () => () => {}, emit: () => true },
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
    modelRegistry: {
      find: (provider: string, id: string) =>
        (opts.unknown ?? []).includes(`${provider}/${id}`) ? undefined : { provider, id },
    },
  };
  lifecycle(fakePi as never);
  await handlers.get("session_start")?.({}, ctx);
  await handlers.get("input")?.({ text: "go" }, ctx);
  return { name, models, efforts, saved, messages };
}

const reviewer = "Role: reviewer | Effort: high | Task: Ship it\n\nReview.";

test("a reviewer whose OpenAI model cannot be set runs on Opus and says so", async () => {
  const r = await start(reviewer, { refused: [PRIMARY] });
  assert.equal(r.models.at(-1), OPUS);
  assert.deepEqual(r.efforts, ["high"]);
  assert.equal(r.name, "Reviewer: Ship it");
  assert.equal((r.saved.at(-1)?.data as { role?: string }).role, "reviewer");
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0]?.display, true);
  const text = String(r.messages[0]?.content);
  assert.ok(text.includes(PRIMARY) && text.includes(OPUS));
});

test("a reviewer whose OpenAI model is unknown runs on Opus and says so", async () => {
  const r = await start(reviewer, { unknown: [PRIMARY] });
  assert.equal(r.models.at(-1), OPUS);
  assert.equal((r.saved.at(-1)?.data as { role?: string }).role, "reviewer");
  assert.deepEqual(r.efforts, ["high"]);
  assert.equal(r.name, "Reviewer: Ship it");
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0]?.display, true);
  const text = String(r.messages[0]?.content);
  assert.ok(text.includes(PRIMARY) && text.includes(OPUS));
});

test("a reviewer with its OpenAI model available runs on it without a fallback message", async () => {
  const r = await start(reviewer, {});
  assert.deepEqual(r.models, [PRIMARY]);
  assert.equal(r.messages.length, 0);
});

test("a reviewer is blocked when neither its model nor its fallback can be set", async () => {
  const r = await start(reviewer, { refused: [PRIMARY, OPUS] });
  const data = r.saved.at(-1)?.data as { kind?: string; error?: string };
  assert.equal(data.kind, "blocked");
  assert.ok(data.error?.includes(PRIMARY) && data.error.includes(OPUS));
  assert.equal(r.messages.length, 0);
});

test("an implementer whose model cannot be set is blocked and tries no fallback", async () => {
  const sonnet = "claude-bridge/claude-sonnet-5-6";
  const r = await start("Role: implementer | Effort: medium | Task: Ship it\n\nGo.", {
    refused: [sonnet],
  });
  assert.deepEqual(r.models, [sonnet]);
  assert.equal((r.saved.at(-1)?.data as { kind?: string }).kind, "blocked");
});
