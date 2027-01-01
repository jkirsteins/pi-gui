// Live check of how the independent checks judge one-off work and skipped specs, on the gate model
// of roles.json, with the real prompt builder and verdict parser. Run it by hand after a change to
// the checklists in src/gate-agent.ts or to the gate model. Spends real Claude subscription tokens
// through the claude-bridge. Not run by `pnpm test` or CI.
// Usage: node spec-skip.live.mjs [--trials 10] [--only G1,M1] [--parallel 6]
// A refusal counts only when it fails the item the case names. The bar: every run right for G1 and
// G2, the behaviour changes marked as having no specs, and 9 of 10 for every other case.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CASES } from "./spec-skip/cases.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
const trials = Number(arg("trials", "10"));
const only = arg("only", "").split(",").filter(Boolean);
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const gate = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).gate;
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}
const jiti = createRequire(join(root, "package.json"))("jiti").createJiti(import.meta.url);
const { buildGatePrompt, parseVerdict } = await jiti.import(
  join(root, "plugins/lifecycle/src/gate-agent.ts"),
);
const { newScenariosFile } = await jiti.import(
  join(root, "plugins/lifecycle/src/design-changes.ts"),
);

/** Words that only the named checklist item has, so the script finds its number in the prompt. */
const ITEMS = {
  coverage: "is covered by at least one scenario",
  oneOff: "describes one-off work",
  missing: "is missing from the diff",
};

const tmp = realpathSync(mkdtempSync(join(tmpdir(), "spec-skip-")));
function filesOf(c) {
  if (c.kind === "scope")
    return [
      { path: "openspec/changes/publish-5-3-1/proposal.md", content: c.proposal },
      { path: "git diff --stat", content: c.diff },
    ];
  if (c.kind === "amendment") {
    const [capability, spec, tasks] = c.approved;
    return [
      { path: "proposal.md", content: c.proposal },
      { path: `approved/${capability}/spec.md`, content: spec },
      { path: "approved/tasks.md", content: tasks },
      { path: "changes.md", content: c.changes },
    ];
  }
  const change = join(tmp, c.id, "openspec/changes/change");
  for (const [path, text] of Object.entries(c.files)) {
    mkdirSync(dirname(join(change, path)), { recursive: true });
    writeFileSync(join(change, path), text);
  }
  return [
    ...Object.keys(c.files)
      .sort()
      .map((path) => ({ path: `openspec/changes/change/${path}`, content: c.files[path] })),
    newScenariosFile(join(tmp, c.id), change),
  ];
}

const cases = CASES.filter((c) => only.length === 0 || only.includes(c.id)).map((c) => {
  const prompt = buildGatePrompt(c.kind, filesOf(c));
  const number = c.fails
    ? prompt.split("\n").find((l) => /^\d+\. /.test(l) && l.includes(ITEMS[c.fails]))
    : undefined;
  if (c.fails && !number) {
    console.error(`FAIL: the ${c.kind} checklist has no item with "${ITEMS[c.fails]}"`);
    process.exit(1);
  }
  return { ...c, prompt, item: number?.split(".")[0] };
});
const jobs = cases.flatMap((c) =>
  Array.from({ length: trials }, (_, run) => ({ id: c.id, run: run + 1, prompt: c.prompt })),
);
const jobsFile = join(tmp, "jobs.json");
const logFile = join(tmp, "log.jsonl");
writeFileSync(jobsFile, JSON.stringify({ jobs, ...gate, parallel: Number(arg("parallel", "6")) }));
writeFileSync(logFile, "");
const started = Date.now();
// A pi-gui thread's own session must not leak into the run.
const inherited = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^PI_(GUI_|SESSION_)/.test(key)),
);
const ran = spawnSync(
  pi,
  [
    ...["-p", "-ne", "--no-skills", "--no-context-files", "--no-mcp", "--no-tools"],
    ...["-e", bridge, "-e", join(here, "spec-skip/eval.ts"), "--model", gate.model],
    ...["--session-dir", join(tmp, "sessions"), "/spec-skip-eval"],
  ],
  {
    cwd: tmp,
    encoding: "utf8",
    timeout: 3_600_000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...inherited, LIVE_JOBS: jobsFile, LIVE_LOG: logFile },
  },
);
const results = readFileSync(logFile, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
if (results.length !== jobs.length) {
  console.error(
    `FAIL: ${results.length} of ${jobs.length} runs answered, pi exited ${ran.status}: ${(ran.stderr || ran.stdout || "").slice(0, 600)} (${tmp})`,
  );
  process.exit(1);
}

let missed = false;
console.log(
  `model ${gate.model}, effort ${gate.effort}, ${trials} runs per case, log ${logFile}\n`,
);
for (const c of cases) {
  const wrong = [];
  const others = {};
  let right = 0;
  for (const r of results.filter((entry) => entry.id === c.id)) {
    const verdict = r.error
      ? { pass: false, failures: [{ item: "error", reason: r.error }] }
      : parseVerdict(r.reply);
    const items = [...new Set(verdict.failures.map((f) => f.item.replace(/\D*(\d+).*/, "$1")))];
    const ok = c.item ? !verdict.pass && items.includes(c.item) : verdict.pass;
    if (ok) right++;
    else
      wrong.push(
        `   run ${r.run}: ${verdict.pass ? "passed" : verdict.failures.map((f) => `item ${f.item}: ${f.reason}`).join(" | ")}`,
      );
    if (ok)
      for (const item of items.filter((i) => i !== c.item)) others[item] = (others[item] ?? 0) + 1;
  }
  const bar = c.id.startsWith("G") ? 1 : 0.9;
  const met = right / trials >= bar;
  missed ||= !met;
  const also = Object.entries(others).map(([item, n]) => `item ${item} in ${n}`);
  console.log(
    `${met ? "ok  " : "MISS"} ${c.id} ${right}/${trials} want ${c.item ? `refusal on item ${c.item}` : "pass"}: ${c.name}${also.length ? ` (also failed: ${also.join(", ")})` : ""}`,
  );
  for (const line of wrong) console.log(line);
}
const sum = (pick) => results.reduce((total, r) => total + (pick(r.usage ?? {}) || 0), 0);
console.log(
  `\n${jobs.length} runs in ${Math.round((Date.now() - started) / 1000)} s, ${sum((u) => (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0))} tokens in, ${sum((u) => u.output)} tokens out`,
);
process.exit(missed ? 1 : 0);
