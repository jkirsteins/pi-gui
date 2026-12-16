// Live cache check. Spends real Claude subscription tokens through the claude-bridge. Not run by `pnpm test` or CI.
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");

let tmp;
const fail = (reason) => {
  console.error(`FAIL: ${reason}${tmp ? ` (kept ${tmp})` : ""}`);
  process.exit(1);
};

if (!existsSync(pi) || !existsSync(bridge)) fail("run pnpm install first");

tmp = realpathSync(mkdtempSync(join(tmpdir(), "task-state-cache-")));
const git = (cwd, ...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
const main = join(tmp, "main");
mkdirSync(join(main, "openspec"), { recursive: true });
git(main, "init", "-q", "-b", "main");
writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
writeFileSync(join(main, "README.md"), "x\n");
git(main, "add", ".");
git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
const wt = join(tmp, "wt");
git(main, "worktree", "add", "-q", wt, "-b", "pi/cache-check");
const stateFile = join(wt, ".pi-gui/bundled-plugins/lifecycle/state.json");
const setStage = (stage) => {
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ stage, taskName: "Cache check" }));
};
setStage("discuss");

const sessions = join(tmp, "sessions");
function run(prompt) {
  const result = spawnSync(
    pi,
    [
      "-p",
      "-ne",
      "--no-skills",
      "--no-context-files",
      "--no-mcp",
      "--no-tools",
      "-e",
      bridge,
      "-e",
      plugin,
      "--model",
      "claude-bridge/claude-haiku-5-5",
      "--session-dir",
      sessions,
      "--session-id",
      "cache-check",
      prompt,
    ],
    { cwd: wt, encoding: "utf8", timeout: 180_000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0)
    fail(`pi exited ${result.status}: ${(result.stderr || result.stdout || "").slice(0, 300)}`);
}

const entriesOf = () => {
  const files = readdirSync(sessions).filter((f) => f.endsWith(".jsonl"));
  if (files.length !== 1) fail(`expected one session file, found ${files.length}`);
  return readFileSync(join(sessions, files[0]), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
};
const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? []).map((p) => (p.type === "text" ? p.text : "")).join("");
const lastAssistantUsage = () => {
  const a = entriesOf()
    .filter((e) => e.type === "message" && e.message.role === "assistant")
    .at(-1);
  return a?.message.usage;
};

run(`Here is some reference code. Reply with only the word OK.\n\n${readFileSync(plugin, "utf8")}`);
const u1 = lastAssistantUsage();
setStage("design");
run("What is the stage in the newest Task state? Reply with only that one word.");

const entries = entriesOf();
let lastUser = -1;
entries.forEach((e, i) => {
  if (e.type === "message" && e.message.role === "user") lastUser = i;
});
const after = entries.slice(lastUser);
const turns = after.filter((e) => e.type === "message" && e.message.role === "assistant");
if (turns.length !== 1)
  fail(`expected one assistant turn after the second user message, found ${turns.length}`);
const turnIndex = after.indexOf(turns[0]);
if (
  !after.some(
    (e, i) =>
      i < turnIndex &&
      e.type === "custom_message" &&
      e.customType === "lifecycle-task-state" &&
      textOf(e.content).includes("- Stage: design"),
  )
)
  fail(
    "no lifecycle-task-state message with Stage: design before the first turn after the second user message",
  );
const assistant = turns[0].message;
if (assistant.stopReason === "error") fail(`assistant error: ${assistant.errorMessage ?? ""}`);
if (!/\bdesign\b/i.test(textOf(assistant.content)))
  fail(`reply does not name design: ${textOf(assistant.content).slice(0, 100)}`);
const u = assistant.usage;
const ratio = u.cacheRead / (u.input + u.cacheRead + u.cacheWrite);
console.log(`run 1: input=${u1?.input} cacheRead=${u1?.cacheRead} cacheWrite=${u1?.cacheWrite}`);
console.log(
  `run 2: input=${u.input} cacheRead=${u.cacheRead} cacheWrite=${u.cacheWrite} ratio=${ratio.toFixed(3)}`,
);
if (!(ratio >= 0.8)) fail(`cache ratio ${ratio.toFixed(3)} is below 0.8`);
rmSync(tmp, { recursive: true, force: true });
console.log("PASS");
