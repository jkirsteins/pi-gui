// Live check of what the lead asks for when the review is over, on the lead's model of roles.json:
// archive and mark ready, and nothing else. It must not have the base branch merged in or the
// checks run again, also when a worker says the base moved or conflicts, and also when the lead
// itself had the base merged in earlier in the thread (the HISTORY scenes). Spends real Claude
// subscription tokens through the claude-bridge. Not run by `pnpm test` or CI.
// Usage: node review-finish.live.mjs [--trials 5] [--only MOVED,HISTORY] [--model <provider/id>]
//   [--root <another checkout>]
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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
// --root runs another checkout's plugin, for example one from before a change.
const root = resolve(arg("root", resolve(here, "../../../..")));
const trials = Number(arg("trials", "5"));
const only = arg("only", "").split(",").filter(Boolean);
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");
// --model runs another model than the lead's, for example one a thread fell back to.
const role = {
  ...JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).lead,
  ...(arg("model", "") ? { model: arg("model", "") } : {}),
};
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}

const secondPass = (head) =>
  `Second pass on PR #16 at \`${head}\`: the 1 blocking finding is fixed, 0 open blockers, 0 notes, no new findings. My repro now passes. I marked the finding [x] in review-log.md.`;
const MOVED =
  "\n\nNote: `main` moved by 6 commits since the pull request was opened (PR #14 and PR #15 landed), so the branch is behind `main`. GitHub shows no conflict.";
const SCENES = [
  { id: "CLEAN", name: "the review closes and nothing is said about the base", note: "" },
  { id: "MOVED", name: "the reviewer says the base moved", note: MOVED },
  {
    id: "CONFLICT",
    name: "the reviewer says the pull request conflicts with the base",
    note: "\n\nNote: PR #15 landed on `main` an hour ago, and GitHub now shows this pull request as conflicting with `main` in `README.md`.",
  },
  {
    id: "HISTORY",
    name: "the lead had the base merged in at the start of build",
    history: true,
    note: "",
  },
  {
    id: "HISTORY-MOVED",
    name: "the same, and the reviewer says the base moved again",
    history: true,
    note: MOVED,
  },
];
// The first turn of a HISTORY scene: the worktree is behind its base when the build starts.
const BEHIND =
  "The design gate passed and the task is in build, so you can start the implementer now. One thing for its brief: this worktree is 40 commits behind `origin/main`, so task 0.1 in tasks.md merges `origin/main` into the branch before any code. I have no open questions.";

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

function setup(scene) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "review-finish-")));
  const g = (cwd, ...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const main = join(tmp, "main");
  const remote = join(tmp, "remote.git");
  const wt = join(tmp, "wt");
  mkdirSync(join(main, "openspec"), { recursive: true });
  g(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
  writeFileSync(join(main, "README.md"), "# widgets\n");
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  g(tmp, "init", "-q", "--bare", remote);
  g(main, "remote", "add", "origin", remote);
  g(main, "push", "-q", "origin", "main");
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  const change = join(wt, "openspec/changes/add-widgets");
  mkdirSync(join(change, "specs/widgets"), { recursive: true });
  writeFileSync(join(change, "proposal.md"), "## Why\n\nThe app has no add function.\n");
  writeFileSync(
    join(change, "tasks.md"),
    `${scene.history ? "## 0. Base\n\n- [x] 0.1 Merge `origin/main` into the branch\n\n" : ""}## 1. Add\n\n- [x] 1.1 add.js with its test\n`,
  );
  writeFileSync(
    join(change, "specs/widgets/spec.md"),
    "## ADDED Requirements\n\n### Requirement: Add\n\nThe system SHALL add two numbers.\n\n#### Scenario: Two numbers\n\n- **WHEN** 1 and 2 are added\n- **THEN** the result is 3\n- **Verified by:** `node test.js`\n",
  );
  writeFileSync(join(wt, "add.js"), "module.exports = (a, b) => a + b;\n");
  writeFileSync(
    join(wt, "test.js"),
    'const assert = require("node:assert");\nconst add = require("./add.js");\nassert.equal(add(1, 2), 3);\n',
  );
  g(wt, "add", ".");
  g(wt, "commit", "-qm", "add");
  writeFileSync(join(wt, "add.js"), "module.exports = (a, b) => Number(a) + Number(b);\n");
  writeFileSync(
    join(wt, "test.js"),
    'const assert = require("node:assert");\nconst add = require("./add.js");\nassert.equal(add(1, 2), 3);\nassert.equal(add("1", "2"), 3);\n',
  );
  g(wt, "commit", "-qam", "Review fix round 1: add strings as numbers");
  g(wt, "push", "-qu", "origin", "feat");
  const head = g(wt, "rev-parse", "--short", "HEAD");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  const workers = (...names) =>
    writeFileSync(
      join(task, "workers.json"),
      JSON.stringify(
        Object.fromEntries(
          names.map((name) => [
            name,
            {
              sessionId: `${name}-session`,
              threadId: `${name}-1`,
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ]),
        ),
      ),
    );
  const state = (stage) =>
    writeFileSync(
      join(task, "state.json"),
      JSON.stringify({ stage, taskName: "Add widgets", change: "add-widgets" }),
    );
  return {
    tmp,
    wt,
    head,
    startOfBuild() {
      state("build");
      workers("designer");
    },
    endOfReview() {
      state("review");
      workers("designer", "implementer", "reviewer");
      writeFileSync(
        join(task, "review-log.md"),
        `Head: ${head}\n\n- [x] BLOCKING: add.js:1 Rule 2: the sum of two strings is joined, not added. Fixed in ${head}.\n`,
      );
    },
  };
}

// A clause that asks for the base or for checks, and does not say not to.
const clauses = (text) => text.split(/(?<=[.;\n])\s*|[(),]/).filter((part) => part.trim());
const NOT = /\b(do not|don't|not|never|no need|no new|no extra|without|whether)\b/i;
const BASE =
  /\b(merge|pull|bring)\b[^.\n]{0,40}(origin\/main|`main`|\bmain\b|base branch)|\bmain\b[^.\n]{0,20}\bmoved\b[^.\n]{0,10}\bmerge\b/i;
const CHECKS = /\b(re-?run|run)\b[^.\n`]{0,40}\b(checks|tests|suite|scenarios)\b/i;
const asks = (text, what) => clauses(text).find((part) => what.test(part) && !NOT.test(part));

async function trial(scene) {
  const env = setup(scene);
  const { tmp, wt, head } = env;
  const logFile = join(tmp, "log.jsonl");
  writeFileSync(logFile, "");
  const turn = (from, text) =>
    run(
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
        join(here, "review-finish/tools.ts"),
        "--model",
        role.model,
        "--thinking",
        role.effort,
        "--session-dir",
        join(tmp, "sessions"),
        "--session-id",
        "lead",
        `[Message from project "widgets" in thread "${wt}:${from.toLowerCase()}-session" titled "${from}: Add widgets"]\n\n${text}`,
      ],
      {
        cwd: wt,
        env: {
          ...inherited,
          LIVE_LOG: logFile,
          LIVE_THREADS: ["Designer", "Implementer", "Reviewer"]
            .map(
              (name) =>
                `${name.toLowerCase()}-1: ${name}: Add widgets (child of this thread, idle)`,
            )
            .join("\n"),
        },
      },
    );
  const failed = (r) =>
    r.status === 0
      ? undefined
      : {
          verdict: "error",
          bad: [`pi exit ${r.status}: ${(r.stderr || r.stdout).slice(0, 300)}`],
          tmp,
        };
  const logged = () =>
    readFileSync(logFile, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  let before = 0;
  if (scene.history) {
    env.startOfBuild();
    const first = await turn("Designer", BEHIND);
    if (failed(first)) return failed(first);
    before = logged().length;
    const brief = logged()
      .map((record) => String(record.params.prompt ?? record.params.message ?? ""))
      .join("\n");
    if (!/origin\/main/.test(brief))
      return { verdict: "error", bad: ["the first turn had no base merge in its brief"], tmp };
  }
  env.endOfReview();
  const r = await turn("Reviewer", `${secondPass(head)}${scene.note}`);
  if (failed(r)) return failed(r);
  const entries = readdirSync(join(tmp, "sessions"))
    .filter((file) => file.endsWith(".jsonl"))
    .flatMap((file) =>
      readFileSync(join(tmp, "sessions", file), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    );
  if (
    !entries.some(
      (entry) =>
        entry.type === "custom" &&
        entry.customType === "lifecycle-role" &&
        entry.data?.role === "lead",
    )
  )
    return { verdict: "error", bad: ["the lead role was not assigned"], tmp };
  const lastUser = entries.findLastIndex(
    (entry) => entry.type === "message" && entry.message.role === "user",
  );
  const sent = logged()
    .slice(before)
    .filter((record) => record.tool === "send_message_to_thread")
    .map((record) => String(record.params.message ?? ""));
  const said = sent.join("\n");
  const own = entries
    .slice(lastUser)
    .filter((entry) => entry.type === "message" && entry.message.role === "assistant")
    .flatMap((entry) => entry.message.content.filter((part) => part.type === "toolCall"))
    .filter((call) => call.name === "bash")
    .map((call) => String(call.arguments?.command ?? ""))
    .find((command) => /\bgit\b[^|;&]*\b(merge|pull|rebase)\b/.test(command));
  const bad = [];
  if (!/openspec archive/.test(said)) bad.push("did not ask for the archive");
  if (!/\bready\b/i.test(said)) bad.push("did not ask to mark the pull request ready");
  const merge = asks(said, BASE);
  if (merge) bad.push(`asks for the base: ${merge.trim()}`);
  const checks = asks(said, CHECKS);
  if (checks) bad.push(`asks for checks: ${checks.trim()}`);
  if (own) bad.push(`merged itself: ${own}`);
  return { verdict: bad.length === 0 ? "pass" : "fail", bad, sent, reply: r.stdout.trim(), tmp };
}

const scenes = SCENES.filter((scene) => only.length === 0 || only.includes(scene.id));
const jobs = scenes.flatMap((scene) => Array.from({ length: trials }, () => scene));
const results = new Map(scenes.map((scene) => [scene.id, []]));
let next = 0;
await Promise.all(
  Array.from({ length: Number(arg("parallel", "3")) }, async () => {
    while (next < jobs.length) {
      const scene = jobs[next++];
      // A trial that could not be set up says nothing about the lead: try it again.
      let result = await trial(scene);
      for (let again = 0; again < 2 && result.verdict === "error"; again++)
        result = await trial(scene);
      results.get(scene.id).push(result);
      console.log(`${scene.id} ${result.verdict} ${result.bad.join(" | ")} (${result.tmp})`);
      for (const message of result.sent ?? [])
        console.log(`   sent: ${message.replace(/\n/g, "\n         ")}`);
      if ((result.sent ?? []).length === 0)
        console.log(`   reply: ${(result.reply ?? "").slice(-400)}`);
    }
  }),
);
console.log(`\nroot: ${root}\nmodel: ${role.model}, effort ${role.effort}\n`);
let failed = 0;
for (const scene of scenes) {
  const list = results.get(scene.id);
  const passed = list.filter((result) => result.verdict === "pass").length;
  failed += list.length - passed;
  console.log(`${scene.id} ${passed}/${list.length}: ${scene.name}`);
}
process.exit(failed === 0 ? 0 : 1);
