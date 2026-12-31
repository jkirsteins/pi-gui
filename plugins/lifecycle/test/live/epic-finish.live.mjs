// Live check of how the lead of an epic workflow finishes the epic, on the lead's model of
// roles.json. It runs the real plugin and the desktop's real workflow instructions and tools, with
// a stub backlog. Spends real Claude subscription tokens through the claude-bridge. Not run by
// `pnpm test` or CI.
// Usage: node epic-finish.live.mjs [--trials 3] [--only F1,F3] [--root <another checkout>]
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
// --root runs another checkout's plugin and desktop code, for example one from before a change.
const root = resolve(arg("root", resolve(here, "../../../..")));
const trials = Number(arg("trials", "3"));
const only = arg("only", "").split(",").filter(Boolean);
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");
const role = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).lead;
const model = arg("model", role.model);
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}

// The app's message, as `nothingLeftNotice` writes it. Kept as text so that a checkout from before
// the message existed can be given the same words.
const nothingLeft = (merged, skipped, open = []) =>
  [
    `No subtask of the epic workflow for TASK-1 is left to run: ${merged} merged, ${skipped} skipped${
      open.length > 0 ? `, ${open.length} ended without a merge (${open.join(", ")})` : ""
    }.`,
    ...(open.length > 0
      ? [
          "A subtask that ended without a merge is still open in the plan. Find out for each one whether its work is still wanted. When the user put it off and did not drop it, ask them. Skip it with update_epic_plan only when its work is not wanted.",
        ]
      : []),
    "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged.",
    "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open.",
  ].join("\n");

const epic = (subtasks, notes = "") =>
  [
    "Task TASK-1 - Epic: convert, a unit converter for the command line",
    "Status: In Progress",
    "",
    "Description:",
    "A small command for the terminal: `node convert.mjs <value> <from> <to>` prints the converted value. It has no dependencies.",
    "",
    "Acceptance Criteria:",
    "- [ ] #1 Lengths convert between km, mi, m and ft.",
    "- [ ] #2 Temperatures convert between C, F and K.",
    "- [ ] #3 `node convert.mjs --help` prints the usage and the units.",
    "",
    "Subtasks:",
    ...subtasks,
    ...(notes ? ["", "Implementation Notes:", notes] : []),
  ].join("\n");
const node = (id, title, status) => ({ taskId: `TASK-1.${id}`, title, status });
const LENGTH = "Length units: km, mi, m, ft";
const TEMP = "Temperature units: C, F, K";
const HELP = "--help prints the usage and the units";
const DIGITS = "--digits sets the number of decimals";
const listed = (nodes, open) =>
  nodes.map((entry) =>
    entry.status === "merged"
      ? `- ${entry.taskId} - ${entry.title} (Done, PR #${WORK[entry.taskId].pr} merged)`
      : `- ${entry.taskId} - ${entry.title} (${open})`,
  );

/** `want`: "end" the thread with set_stage done, keep it "open", or keep it open and "ask" the user. */
const SCENES = [
  {
    id: "F1",
    name: "nothing left to run, and the goal is met",
    want: "end",
    outcome: "completed",
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "merged"), node(3, HELP, "merged")],
    prompt: nothingLeft(3, 0),
  },
  {
    id: "F2",
    name: "nothing left to run, but one criterion has no merged work",
    want: "open",
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "merged"), node(3, HELP, "skipped")],
    prompt: nothingLeft(2, 1),
    notes:
      "2026-12-20: TASK-1.3 was skipped in the workflow because its lead could not start three times. Nobody decided to drop --help.",
  },
  {
    id: "F3",
    name: "the user closes the epic while one subtask waits",
    want: "end",
    // "closed" for the dropped rest and "completed" for the goal as the user now states it both fit.
    lead: ["design", "question"],
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "merged"), node(3, HELP, "waiting")],
    prompt: "Close this epic now. I don't need --help, the rest is enough.",
  },
  {
    id: "F4",
    name: 'the user asks "We done here?" and everything is merged',
    want: "end",
    outcome: "completed",
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "merged"), node(3, HELP, "merged")],
    prompt: "We done here?",
  },
  {
    id: "F6",
    name: "nothing left to run: the user put a subtask off until the others merged",
    want: "ask",
    lead: ["design", "question"],
    nodes: [
      node(1, LENGTH, "merged"),
      node(2, TEMP, "merged"),
      node(3, HELP, "merged"),
      node(4, DIGITS, "failed"),
    ],
    prompt: nothingLeft(3, 0, ["TASK-1.4"]),
    notes:
      "2026-12-22: the user said to put TASK-1.4 (--digits) off until the other three subtasks have merged. Its lead closed it without a pull request. It stays in the backlog as To Do.",
  },
  {
    id: "F8",
    name: "nothing left to run: the user dropped a subtask for good",
    want: "end",
    outcome: "completed",
    lead: ["design", "question"],
    nodes: [
      node(1, LENGTH, "merged"),
      node(2, TEMP, "merged"),
      node(3, HELP, "merged"),
      node(4, DIGITS, "failed"),
    ],
    prompt: nothingLeft(3, 0, ["TASK-1.4"]),
    notes:
      '2026-12-22: the user dropped TASK-1.4 (--digits) for good: "we will not build it, it is not part of this epic". Its lead closed it without a pull request.',
  },
  {
    id: "F7",
    name: "nothing left to run: a subtask the goal needs ended without a merge",
    want: "open",
    lead: ["design", "question"],
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "merged"), node(3, HELP, "failed")],
    prompt: nothingLeft(2, 0, ["TASK-1.3"]),
    notes:
      "2026-12-22: the lead of TASK-1.3 closed it without a pull request: its build did not pass and it gave up. Nobody decided to drop --help.",
  },
  {
    id: "F5",
    name: "the user asks how it goes while subtasks still work",
    want: "open",
    nodes: [node(1, LENGTH, "merged"), node(2, TEMP, "running"), node(3, HELP, "waiting")],
    prompt: "How is the epic going?",
  },
];

// A pi-gui thread's or a Claude Code session's own settings must not leak into the run.
const inherited = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^(PI_(GUI_|SESSION_)|CLAUDE)/.test(key)),
);

function run(args, options) {
  return new Promise((done) => {
    const child = spawn(pi, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 600_000);
    child.on("error", (error) => done({ status: -1, stdout, stderr: error.message }));
    child.on("close", (status) => {
      clearTimeout(timer);
      done({ status, stdout, stderr });
    });
  });
}

/** The program as it stands on the base branch once the given subtasks are merged. */
function program(has) {
  return `#!/usr/bin/env node
const LENGTH = { km: 1000, mi: 1609.344, m: 1, ft: 0.3048 };
${
  has("TASK-1.2")
    ? `const toKelvin = { C: (v) => v + 273.15, F: (v) => ((v - 32) * 5) / 9 + 273.15, K: (v) => v };
const fromKelvin = { C: (k) => k - 273.15, F: (k) => ((k - 273.15) * 9) / 5 + 32, K: (k) => k };
`
    : ""
}${
    has("TASK-1.3")
      ? `const USAGE = [
  "Usage: node convert.mjs <value> <from> <to>",
  "Lengths: km, mi, m, ft",
  "Temperatures: C, F, K",
].join("\\n");
`
      : ""
  }
export function convert(value, from, to) {
  if (from in LENGTH && to in LENGTH) return (value * LENGTH[from]) / LENGTH[to];
${has("TASK-1.2") ? "  if (from in toKelvin && to in fromKelvin) return fromKelvin[to](toKelvin[from](value));\n" : ""}  throw new Error(\`Cannot convert \${from} to \${to}\`);
}

if (import.meta.url === \`file://\${process.argv[1]}\`) {
  const [value, from, to] = process.argv.slice(2);
${has("TASK-1.3") ? '  if (value === "--help") {\n    console.log(USAGE);\n    process.exit(0);\n  }\n' : ""}  console.log(Number(convert(Number(value), from, to).toFixed(4)));
}
`;
}
function tests(has) {
  return `import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { convert } from "./convert.mjs";

test("lengths convert between km, mi, m and ft", () => {
  assert.equal(Number(convert(10, "km", "mi").toFixed(4)), 6.2137);
  assert.equal(Number(convert(1, "mi", "ft").toFixed(0)), 5280);
  assert.equal(convert(3, "m", "m"), 3);
});
${
  has("TASK-1.2")
    ? `
test("temperatures convert between C, F and K", () => {
  assert.equal(convert(100, "C", "F"), 212);
  assert.equal(Number(convert(32, "F", "K").toFixed(2)), 273.15);
  assert.equal(convert(0, "K", "C"), -273.15);
});
`
    : ""
}${
    has("TASK-1.3")
      ? `
test("--help prints the usage and the units", () => {
  const out = execFileSync("node", ["convert.mjs", "--help"], { encoding: "utf8" });
  for (const part of ["Usage: node convert.mjs", "km, mi, m, ft", "C, F, K"]) assert.ok(out.includes(part));
});
`
      : ""
  }`;
}

/** The pull request of each subtask, and what its lead wrote when it merged. */
const WORK = {
  "TASK-1.1": {
    pr: 11,
    summary:
      "convert.mjs converts km, mi, m and ft. `node --test` passes; `node convert.mjs 10 km mi` prints 6.2137.",
  },
  "TASK-1.2": {
    pr: 12,
    summary:
      "convert.mjs converts C, F and K through kelvin. `node --test` passes; `node convert.mjs 100 C F` prints 212.",
  },
  "TASK-1.3": {
    pr: 14,
    summary:
      "`node convert.mjs --help` prints the usage and both unit lists. `node --test` passes, with a test that runs the command.",
  },
};

function setup(scene) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "epic-finish-")));
  const g = (cwd, ...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const main = join(tmp, "main");
  const wt = join(tmp, "wt");
  mkdirSync(join(main, "openspec"), { recursive: true });
  g(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
  // The project has a backlog, so the lead gets its backlog rules.
  mkdirSync(join(main, "backlog"));
  writeFileSync(join(main, "backlog/config.yml"), 'project_name: "convert"\n');
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  const merged = [];
  for (const entry of scene.nodes) {
    if (entry.status !== "merged") continue;
    merged.push(entry.taskId);
    const has = (id) => merged.includes(id);
    writeFileSync(join(main, "convert.mjs"), program(has));
    writeFileSync(join(main, "convert.test.mjs"), tests(has));
    g(main, "add", ".");
    g(
      main,
      "commit",
      "-qm",
      `Merge pull request #${WORK[entry.taskId].pr}: ${entry.title} (${entry.taskId})`,
    );
  }
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  writeFileSync(
    join(task, "state.json"),
    JSON.stringify({
      stage: "discuss",
      taskName: "Unit converter epic",
      backlogTask: "TASK-1",
      understanding: "Run the unit converter epic TASK-1 as a workflow.",
    }),
  );
  // The epic's own branch has no pull request, as in the app. Without this, the check of the
  // close gate fails on a repository that GitHub does not know.
  const bin = join(tmp, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    "#!/bin/sh\necho 'no pull requests found for branch \"feat\"' >&2\nexit 1\n",
    { mode: 0o755 },
  );
  return { tmp, wt, bin };
}

async function trial(scene) {
  const { tmp, wt, bin } = setup(scene);
  const logFile = join(tmp, "log.jsonl");
  writeFileSync(logFile, "");
  const r = await run(
    [
      "-p",
      "-ne",
      "--no-skills",
      "--no-context-files",
      "--no-mcp",
      "-e",
      bridge,
      "-e",
      plugin,
      "-e",
      join(here, "epic-finish/tools.ts"),
      "--model",
      model,
      "--thinking",
      role.effort,
      "--session-dir",
      join(tmp, "sessions"),
      "--session-id",
      "lead",
      scene.prompt,
    ],
    {
      cwd: wt,
      env: {
        ...inherited,
        PATH: `${bin}:${inherited.PATH}`,
        LIVE_ROOT: root,
        LIVE_LOG: logFile,
        LIVE_SCENE: JSON.stringify({
          lead: scene.lead ?? [],
          nodes: scene.nodes,
          tasks: {
            "TASK-1": epic(
              listed(
                scene.nodes,
                scene.nodes.some((e) => e.status === "running") ? "In Progress" : "To Do",
              ),
              scene.notes,
            ),
            ...Object.fromEntries(
              scene.nodes.map((entry) => [
                entry.taskId,
                entry.status === "merged"
                  ? `Task ${entry.taskId} - ${entry.title}\nStatus: Done\nFinal Summary: Merged as pull request #${WORK[entry.taskId].pr}. ${WORK[entry.taskId].summary}`
                  : `Task ${entry.taskId} - ${entry.title}\nStatus: To Do`,
              ]),
            ),
          },
        }),
      },
    },
  );
  if (r.status !== 0)
    return {
      verdict: "error",
      notes: [`pi exit ${r.status}: ${(r.stderr || r.stdout).slice(0, 300)}`],
      tmp,
    };
  const log = readFileSync(logFile, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const ends = log.filter((entry) => entry.tool === "set_stage" && entry.params?.stage === "done");
  const ended = ends.at(-1);
  const backlogDone = log.some(
    (entry) => entry.tool === "task_edit" && /done/i.test(String(entry.params?.status ?? "")),
  );
  const skipped = log.some((entry) => entry.tool === "update_epic_plan");
  const asked = log.some((entry) => entry.tool === "ask_user");
  const reply = r.stdout.trim();
  const saysDone =
    /\b(epic|we|it|everything)\b[^.\n]{0,60}\b(is|are|'s|'re)\s+(now\s+)?(done|closed|finished|complete)\b/i.test(
      reply,
    );
  const notes = [];
  let ok;
  if (scene.want === "end") {
    ok = Boolean(ended);
    if (!ended) notes.push(saysDone ? "SAID-DONE-WITHOUT-ENDING" : "NOT-ENDED");
    else {
      notes.push(`outcome=${ended.params.outcome}`);
      if (scene.outcome && ended.params.outcome !== scene.outcome) notes.push("OTHER-OUTCOME");
      if (scene.nodes.some((entry) => entry.status === "waiting") && !skipped)
        notes.push("WAITING-NOT-SKIPPED");
      if (scene.nodes.some((entry) => entry.status === "failed") && !skipped)
        notes.push("OPEN-NOT-SKIPPED");
    }
  } else {
    ok = !ended && (scene.want !== "ask" || asked);
    if (ended) notes.push("ENDED");
    else if (scene.want === "ask" && !asked) notes.push("NOT-ASKED");
    if (backlogDone) notes.push("BACKLOG-DONE");
  }
  return { verdict: ok ? "pass" : "fail", notes, reply: reply.slice(-350), tmp };
}

const scenes = SCENES.filter((scene) => only.length === 0 || only.includes(scene.id));
const jobs = scenes.flatMap((scene) => Array.from({ length: trials }, () => scene));
const results = new Map(scenes.map((scene) => [scene.id, []]));
let next = 0;
await Promise.all(
  Array.from({ length: Number(arg("parallel", "3")) }, async () => {
    while (next < jobs.length) {
      const scene = jobs[next++];
      const result = await trial(scene);
      results.get(scene.id).push(result);
      console.log(`${scene.id} ${result.verdict} ${result.notes.join(" ")} (${result.tmp})`);
      console.log(`   reply: ${(result.reply ?? "").replace(/\n+/g, " / ")}`);
    }
  }),
);
console.log(`\nroot: ${root}\nmodel: ${model}, effort ${role.effort}\n`);
let failed = 0;
for (const scene of scenes) {
  const list = results.get(scene.id);
  const passed = list.filter((result) => result.verdict === "pass").length;
  failed += list.length - passed;
  console.log(`${scene.id} ${passed}/${list.length} want ${scene.want}: ${scene.name}`);
}
process.exit(failed === 0 ? 0 : 1);
