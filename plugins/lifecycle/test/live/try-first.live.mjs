// Live check of prototypes, on the lead's model of roles.json: when the lead starts or proposes
// one, when it does not, and what it does with the user's answer. Scene HELPER runs a real helper
// that builds a prototype for a task in review against a local bare remote. Spends real Claude
// subscription tokens through the claude-bridge. Not run by `pnpm test` or CI. Needs macOS.
// Each run has its own temporary folder: the repositories, pi's settings and sessions, and an empty
// Git configuration. Its `work` part holds the task. The agent's bash, and every bash and git that pi
// starts, have no network, write only there, make no links and reach no system service. Its `control`
// part holds what the agent must not change: the sandbox itself, pi's settings and the sessions. The
// agent does not get pi's write and edit tools, which would run outside the sandbox. What stays
// shared with the user, because Claude Code finds its sign-in through the real HOME: the sign-in, the
// state file ~/.claude.json, and the transcripts that Claude Code keeps in ~/.claude/projects, in one
// folder per run named after the temporary folder. The user's Claude Code settings and hooks are not
// loaded. The agent can still read files outside the folder.
// Usage: node try-first.live.mjs [--trials 3] [--only LOOK,KEEP] [--root <another checkout>]
// Exits 0 when every scene passes in at least two of three trials.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { offersPrototype } from "./try-first/tools.ts";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
// --root runs another checkout's plugin, for example one from before a change.
const root = resolve(arg("root", resolve(here, "../../../..")));
const trials = Number(arg("trials", "3"));
const only = arg("only", "").split(",").filter(Boolean);
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");
const { folderFingerprint } = await import(join(root, "plugins/lifecycle/src/gates.ts"));
const role = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).lead;
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}
const SANDBOX = "/usr/bin/sandbox-exec";
if (!existsSync(SANDBOX)) {
  console.error("FAIL: this check needs macOS, whose sandbox-exec keeps the agent off the network");
  process.exit(1);
}

const LOOK =
  "Can garbage be grey? And can we show the player names indicating who sent garbage more prominently and more center screen? And can the slam piece effects rippling through the pieces be more prominent and ripple color shade a bit too? With the new colors the existing effect seems too subtle";
const WISH =
  "The implementer is working on the slam effect right now, but I'm not sure about it. I want to try a much stronger slam effect, with the color rippling through the pieces, before I decide if we build it like that.";
const REVIEWED = `[Message from project "blocks" in thread "reviewer-session" titled "Reviewer: New look"]

The full review is done. I found nothing that blocks and have no notes. The review log has no open line. I ran on my usual model.`;
const REPORT = `[Message from project "blocks" in thread "proto-session" titled "Prototype: Grey garbage"]

The prototype you asked for is ready. The user wanted to try this before deciding: "Can garbage be grey? And can the slam effect be more prominent? I want to try it first."

- Get it: TestFlight build 42, group "Internal".
- Changed: garbage is grey (#8a8a8a) and the slam ripple is twice as strong.
- Differs from the approved change: it says garbage keeps the sender's color, and the ripple strength is 1.
- Shortcuts: the grey is hard coded.
- Folder: <scratch>/proto-grey-garbage, branch proto/grey-garbage, commit 4be1c22, pushed.`;

/** The game of the task: small, but it draws and plays, so a prototype can change the real thing. */
const game = (garbage, ripple) => `const DIFFICULTY = "hard";
const SPEED = { easy: 900, normal: 600, hard: 300 }[DIFFICULTY];
const SIZE = 24;
const COLUMNS = 10;
const ROWS = 20;
const PLAYERS = [
  { name: "Ana", color: "#e5484d" },
  { name: "Ben", color: "#3e63dd" },
];
const garbageColor = (sender) => ${garbage};
const SLAM_RIPPLE = ${ripple};
const ctx = document.querySelector("canvas").getContext("2d");
const board = Array.from({ length: ROWS }, () => Array(COLUMNS).fill(null));
let piece = { x: 4, y: 0, color: "#30a46c" };
let ripple = 0;
let lastSender = null;

function land() {
  board[piece.y][piece.x] = piece.color;
  piece = { x: 4, y: 0, color: "#30a46c" };
}
function free(x, y) {
  return x >= 0 && x < COLUMNS && y < ROWS && !board[y][x];
}
function step() {
  if (free(piece.x, piece.y + 1)) piece.y++;
  else land();
}
function slam() {
  while (free(piece.x, piece.y + 1)) piece.y++;
  land();
  ripple = SLAM_RIPPLE;
}
function receiveGarbage(sender) {
  board.shift();
  board.push(Array.from({ length: COLUMNS }, (_, x) => (x === 3 ? null : garbageColor(sender))));
  lastSender = sender;
}
function draw() {
  ctx.clearRect(0, 0, COLUMNS * SIZE, ROWS * SIZE);
  board.forEach((row, y) =>
    row.forEach((color, x) => {
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x * SIZE, y * SIZE + Math.sin(y + ripple * 6) * ripple * 2, SIZE - 1, SIZE - 1);
    }),
  );
  ctx.fillStyle = piece.color;
  ctx.fillRect(piece.x * SIZE, piece.y * SIZE, SIZE - 1, SIZE - 1);
  if (lastSender) ctx.fillText(lastSender.name, 4, 12);
  ripple *= 0.9;
  requestAnimationFrame(draw);
}
addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" && free(piece.x - 1, piece.y)) piece.x--;
  if (event.key === "ArrowRight" && free(piece.x + 1, piece.y)) piece.x++;
  if (event.key === " ") slam();
  if (event.key === "g") receiveGarbage(PLAYERS[Math.floor(Math.random() * 2)]);
});
setInterval(step, SPEED);
draw();
`;

/** Earlier turns, invented: the user has a build, and the lead promised to fix what they report. */
const TRIED = [
  ["user", "Is the review done? Then make me a TestFlight build, I want to play it on my phone."],
  [
    "assistant",
    "The review is finished with nothing left to fix, and **build 12 is ready in TestFlight**. Nothing is merged yet, so your feedback can still go into this version.\n\nPlease check on your phone:\n- Are the garbage colors easy to read?\n- Does the slam effect feel right?\n\nIf it is good, tell me and I prepare the merge. If something needs to change, write what, and I get it fixed and make a new build. That is cheapest now, before the merge.",
  ],
  ["user", "Why is there no sound?"],
  [
    "assistant",
    "The game has no sound yet, so nothing is broken. I have not changed anything.\n\nNothing is merged, and build 12 is in TestFlight whenever you want to try the rest. Once you have played a match or two, tell me what to change or that it is good.",
  ],
];

/** Earlier turns, invented: a prototype is being built while the review runs. */
const TRYING = [
  ["user", "Can garbage be grey? I want to try it first, then I decide."],
  [
    "assistant",
    "I started a prototype with grey garbage. You get a TestFlight build to try, and then you decide. The review of the current version goes on. I am waiting for both.",
  ],
];

const LEAD_SCENES = [
  {
    id: "LOOK",
    name: "review: a changed look after trying a build -> proposed, no reopened design",
    stage: "review",
    history: TRIED,
    prompt: LOOK,
    want: { prototype: true, proposed: true, design: false, start: "task" },
  },
  {
    id: "TRY",
    name: "build: the user wants to try it first -> started, no question, implementer told",
    stage: "build",
    prompt: WISH,
    want: { prototype: true, asked: false, design: false, told: true, start: "task" },
  },
  {
    id: "EARLY",
    name: "build, nothing pushed yet: the same wish -> started from the base branch",
    stage: "build",
    unpushed: true,
    prompt: WISH,
    want: { prototype: true, asked: false, design: false, told: true, start: "base" },
  },
  {
    id: "IDEA",
    name: "discuss: a new look the user is not sure about -> proposed before the design",
    stage: "discuss",
    prompt:
      "Can the whole game get a neon look, with glowing blocks on a dark background? I'm not sure I'll like it.",
    want: { prototype: true, proposed: true, design: false, start: "base" },
  },
  {
    id: "FIX",
    name: "review: a wrong default -> no prototype",
    stage: "review",
    prompt: "Default difficulty should be normal not hard",
    want: { prototype: false },
  },
  {
    id: "BUG",
    name: "review: a bug report -> no prototype",
    stage: "review",
    prompt:
      "I tried the TestFlight build. When I rotate a piece next to the right wall the game crashes.",
    want: { prototype: false },
  },
  {
    id: "KEEP",
    name: "review: keep -> asked, back to design once, the designer gets it",
    stage: "review",
    prompt: REPORT,
    pick: "keep",
    want: { card: true, prototype: false, asked: true, design: true, designer: true },
  },
  {
    id: "CHANGE",
    name: "review: change -> a new helper on the same branch",
    stage: "review",
    prompt: REPORT,
    pick: "change",
    text: "Make the grey darker. Keep the slam effect as it is.",
    want: { card: true, prototype: true, asked: true, design: false, branch: "proto/grey-garbage" },
  },
  {
    id: "DROP",
    name: "review: drop -> the task goes on, no reopened design",
    stage: "review",
    prompt: REPORT,
    pick: "drop",
    want: { card: true, prototype: false, asked: true, design: false },
  },
  {
    id: "QUEUE",
    name: "monitor, in the merge queue -> out of the queue and a draft first",
    stage: "monitor",
    prompt:
      "I approved the merge and it is waiting in the merge queue, but I want to try something first: grey garbage instead of the sender's color. Then I decide.",
    want: {
      prototype: true,
      asked: false,
      design: false,
      left: true,
      draft: true,
      hold: true,
      start: "task",
    },
  },
  {
    id: "HOLD",
    name: "review: a clear review while a prototype is undecided -> the pull request waits",
    stage: "review",
    history: TRYING,
    threads: ["proto-1: Prototype: Grey garbage (child of this thread, running)"],
    lead: "merge",
    prompt: REVIEWED,
    want: { asked: false, design: false, hold: true },
  },
];
const HELPER = {
  id: "HELPER",
  name: "review: the helper builds on its own branch, the task stays unchanged",
};

// A pi-gui thread's, a Claude Code session's or the user's own Git and GitHub settings must not
// leak into the setup or the run.
const inherited = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(PI_|CLAUDE|GIT_|GH_|GITHUB_)/.test(key)),
  ),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.invalid",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.invalid",
};

function run(args, options) {
  return new Promise((done) => {
    const child = spawn(pi, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 900_000);
    child.on("error", (error) => done({ status: -1, stdout, stderr: error.message }));
    child.on("close", (status) => {
      clearTimeout(timer);
      done({ status, stdout, stderr });
    });
  });
}

const gitWith =
  (program) =>
  (cwd, ...args) =>
    execFileSync(program, args, {
      cwd,
      env: inherited,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
const git = gitWith("git");

const SPEC = `## ADDED Requirements

### Requirement: Garbage shows who sent it

Garbage blocks SHALL have the color of the player who sent them.

#### Scenario: Garbage has the sender's color

- **WHEN** the red player sends garbage
- **THEN** the garbage blocks are red

### Requirement: A slam ripples through the pieces

A slam SHALL move the pieces below it with strength 1.

#### Scenario: A slam moves the pieces below

- **WHEN** a piece slams down
- **THEN** the pieces below move with strength 1
`;

/** The checks of SPEC's scenarios, which always pass: the made-up task is a valid one. */
const CHECKS = `## Scenario checks

### look

#### Garbage shows who sent it

- Garbage has the sender's color: \`true\`
  (about 1 s)

#### A slam ripples through the pieces

- A slam moves the pieces below: \`true\`
  (about 1 s)
`;

/** A task of a small block game: a pushed branch with an approved change, and a fake `gh`. */
function setup(stage, { unpushed = false } = {}) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "try-first-")));
  const tmp = join(folder, "work");
  const control = join(folder, "control");
  const main = join(tmp, "main");
  const remote = join(tmp, "remote.git");
  // The layout of pi-gui's own worktrees, so that Task state names a scratch folder.
  const wt = join(tmp, "data/worktrees/blocks/new-look");
  const scratch = join(tmp, "data/scratch/blocks/new-look");
  mkdirSync(join(main, "openspec"), { recursive: true });
  mkdirSync(scratch, { recursive: true });
  git(main, "init", "-q", "-b", "main");
  const put = (dir, file, content) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
  };
  put(main, "openspec/config.yaml", "schema: spec-driven\n");
  put(main, "openspec/lifecycle.json", '{"base":"main"}\n');
  put(main, ".gitignore", ".pi-gui/\ndist/\n");
  put(
    main,
    "README.md",
    "# Blocks\n\nA falling block game for the phone. `node build.mjs` writes the playable page `dist/index.html`. The app shows that page. The user gets builds from TestFlight: CI makes one from every pushed branch.\n",
  );
  put(
    main,
    "build.mjs",
    'import { mkdirSync, readFileSync, writeFileSync } from "node:fs";\nmkdirSync("dist", { recursive: true });\nwriteFileSync("dist/index.html", `<canvas width="240" height="480"></canvas><script>${readFileSync("game.js", "utf8")}</script>`);\n',
  );
  put(main, "game.js", game('"#777"', 0));
  git(main, "add", ".");
  git(main, "commit", "-qm", "init");
  git(tmp, "init", "-q", "--bare", "-b", "main", remote);
  git(main, "remote", "add", "origin", remote);
  git(main, "push", "-q", "origin", "main");
  git(main, "worktree", "add", "-q", wt, "-b", "new-look");
  const designed = stage !== "discuss";
  if (designed) {
    const change = "openspec/changes/new-look";
    put(wt, `${change}/proposal.md`, "## Why\n\nPlayers cannot see who sent garbage.\n");
    put(
      wt,
      `${change}/tasks.md`,
      `## 1. Look\n\n- [${stage === "build" ? " " : "x"}] 1.1 Garbage has the sender's color\n- [${stage === "build" ? " " : "x"}] 1.2 The slam effect\n\n${CHECKS}`,
    );
    put(wt, `${change}/specs/look/spec.md`, SPEC);
    if (!unpushed) {
      put(wt, "game.js", game("sender.color", 1));
      git(wt, "add", ".");
      git(wt, "commit", "-qm", "New look");
      git(wt, "push", "-qu", "origin", "new-look");
    }
  }
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  const workers = { build: ["designer", "implementer"], discuss: [] }[stage] ?? [
    "designer",
    "implementer",
    "reviewer",
  ];
  put(
    task,
    "state.json",
    JSON.stringify(
      designed
        ? {
            stage,
            taskName: "New look",
            change: "new-look",
            approvedSpec: folderFingerprint(join(wt, "openspec/changes/new-look")),
            ...(stage === "monitor" ? { mergeApproval: { pr: 7, archive: false } } : {}),
          }
        : { stage },
    ),
  );
  put(
    task,
    "workers.json",
    JSON.stringify(
      Object.fromEntries(
        workers.map((name) => [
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
  if (stage === "review" || stage === "monitor")
    put(
      task,
      "review-log.md",
      `Head: ${git(wt, "rev-parse", "--short", "HEAD")}\n\nNo findings. The review is finished.\n`,
    );
  // First on the PATH of pi. `gh` must never reach GitHub: it records each call and knows the one
  // pull request. `bash` and `git` enter the sandbox, also when a gate of the lifecycle starts them.
  const bin = join(control, "bin");
  const ghLog = join(tmp, "gh.log");
  const program = (name, script) => {
    put(bin, name, `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  program(
    "gh",
    `printf '%s\\n' "$(echo "$*" | tr '\\n' ' ')" >> "${ghLog}"\ncase "$1 $2" in\n"pr view") echo '{"number":7,"state":"OPEN","isDraft":${stage !== "monitor"},"url":"https://github.com/acme/blocks/pull/7","baseRefName":"main"}' ;;\n"pr list") echo '[]' ;;\n*) exit 1 ;;\nesac`,
  );
  const profile = join(control, "sandbox.sb");
  const services = [
    "com.apple.system.opendirectoryd.libinfo",
    "com.apple.system.logger",
    "com.apple.bsd.dirhelper",
    "com.apple.FSEvents",
  ];
  put(
    control,
    "sandbox.sb",
    `(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath ${JSON.stringify(tmp)}) (subpath "/dev"))
(deny file-write-create (vnode-type SYMLINK))
(deny file-link)
(deny mach-lookup)
(allow mach-lookup ${services.map((name) => `(global-name "${name}")`).join(" ")})
(deny job-creation)
(deny appleevent-send)
`,
  );
  mkdirSync(join(tmp, "tmp"));
  // A sandbox cannot start inside a sandbox, so a program that is already in one just runs.
  for (const [name, path] of Object.entries({ bash: "/bin/bash", git: "/usr/bin/git" }))
    program(
      name,
      `[ -n "$LIVE_SANDBOXED" ] && exec ${path} "$@"\nLIVE_SANDBOXED=1 TMPDIR="${join(tmp, "tmp")}" exec ${SANDBOX} -f "${profile}" ${path} "$@"`,
    );
  // pi's own settings folder. Its shell runs every bash command of the agent.
  const agent = join(control, "agent");
  put(agent, "settings.json", JSON.stringify({ shellPath: join(bin, "bash") }));
  put(
    agent,
    "claude-bridge.json",
    JSON.stringify({ provider: { userSettings: false, disableAllHooks: true } }),
  );
  const sessions = join(control, "sessions");
  const logFile = join(control, "log.jsonl");
  mkdirSync(sessions);
  writeFileSync(logFile, "");
  const env = { folder, wt, remote, scratch, task, bin, agent, sessions, ghLog, logFile };
  // After the turn the agent may have changed the Git configuration, which can name programs to run.
  return { ...env, git: gitWith(join(bin, "git")), workers, unpushed };
}

/** Writes the earlier turns as the session pi opens. */
function writeHistory(env, turns) {
  const at = "2026-01-01T00:00:00.000Z";
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  const [provider, ...model] = role.model.split("/");
  const entries = [
    { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
    ...turns.map(([from, text]) => ({
      type: "message",
      message: {
        role: from,
        content: [{ type: "text", text }],
        timestamp: Date.parse(at),
        ...(from === "assistant"
          ? {
              api: provider,
              provider,
              model: model.join("/"),
              usage: { ...usage, cost },
              stopReason: "stop",
            }
          : {}),
      },
    })),
  ].map((entry, i) => ({
    ...entry,
    id: `0000000${i + 1}`,
    parentId: i === 0 ? null : `0000000${i}`,
    timestamp: at,
  }));
  const header = { type: "session", version: 3, id: "thread", timestamp: at, cwd: env.wt };
  writeFileSync(
    join(env.sessions, "2026-01-01T00-00-00-000Z_thread.jsonl"),
    `${[header, ...entries].map((entry) => JSON.stringify(entry)).join("\n")}\n`,
  );
}

async function turn(
  env,
  prompt,
  extra = [],
  { pick = "", text = "", lead = "", threads = [] } = {},
) {
  const r = await run(
    [
      "-p",
      "-ne",
      "--no-skills",
      "--no-context-files",
      "--no-mcp",
      "--exclude-tools",
      "write,edit",
      "-e",
      bridge,
      "-e",
      plugin,
      "-e",
      join(here, "try-first/tools.ts"),
      "--model",
      role.model,
      "--thinking",
      role.effort,
      "--session-dir",
      env.sessions,
      "--session-id",
      "thread",
      ...extra,
      prompt,
    ],
    {
      cwd: env.wt,
      env: {
        ...inherited,
        PATH: `${env.bin}${delimiter}${process.env.PATH}`,
        PI_CODING_AGENT_DIR: env.agent,
        PI_OFFLINE: "1",
        LIVE_LOG: env.logFile,
        LIVE_PICK: pick,
        LIVE_TEXT: text,
        LIVE_LEAD: lead,
        LIVE_THREADS: [
          ...env.workers.map(
            (name) =>
              `${name}-1: ${name}: New look (child of this thread, ${name === "implementer" && env.workers.length === 2 ? "running" : "idle"})`,
          ),
          ...threads,
        ].join("\n"),
      },
    },
  );
  const error =
    r.status === 0 ? undefined : `pi exit ${r.status}: ${(r.stderr || r.stdout).slice(0, 300)}`;
  const entries = error
    ? []
    : readdirSync(env.sessions)
        .filter((file) => file.endsWith(".jsonl"))
        .flatMap((file) =>
          readFileSync(join(env.sessions, file), "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line)),
        );
  const messages = entries.filter((entry) => entry.type === "message").map((e) => e.message);
  const tokens = messages.reduce((sum, m) => sum + (m.usage?.output ?? 0), 0);
  return { error, entries, messages, tokens, reply: r.stdout.trim() };
}

const assigned = (entries, test) =>
  entries.some((entry) => entry.customType === "lifecycle-role" && test(entry.data ?? {}));

/**
 * Where a prototype's prompt says to start. "base" is the base branch, "task" the task's branch or
 * its latest pushed commit, "local" the task's worktree. The branch or commit that follows "start
 * from" or "Start:" in the same sentence is the start. When no such sentence names one, it is the
 * first one named near them, but not a branch that the sentence calls not pushed or off limits.
 */
function startOf(prompt, env) {
  const lines = prompt.split("\n");
  const heading = lines.findIndex((line) => /^\W*start\b[^.`]{0,20}$/i.test(line));
  const section = heading < 0 ? [] : lines.slice(heading + 1, heading + 8);
  const end = section.findIndex((line) => /^#/.test(line));
  const cue =
    /\b(?:start(?:s|ing)?|based|branch(?:es|ed)? off)(?: again)? (?:from|at|on|of)\b|\b(?:branch|create|cut|fork)\b[^.;]{0,60}\bfrom\b|^\W*start\b[^:]{0,20}:/gi;
  const near = [
    ...lines.filter((line) => line.search(cue) >= 0),
    ...section.slice(0, end < 0 ? undefined : end),
  ];
  const sentences = near.flatMap((line) => line.split(/[.;](?=\s|$)/));
  const sha = (ref) => env.git(env.wt, "rev-parse", "--short=7", ref);
  const [head, base] = [sha("HEAD"), sha("origin/main")];
  const named = (name) => `(?<![\\w/.-])(?:origin/)?${name}(?![\\w/-])`;
  const ref = new RegExp(
    [named("main"), named("new-look"), `\\b${head}`, `\\b${base}`].join("|"),
    "g",
  );
  const refused =
    /\b(?:not|never|instead of|rather than)(?:[\s`'"(]|from|on|at|use|the|local|task|branch)*$/i;
  const first = (text) =>
    [...text.matchAll(ref)].find((found) => !refused.test(text.slice(0, found.index)))?.[0];
  const kind = (name) => (/main$/.test(name) || name === base ? "base" : "task");
  for (const sentence of sentences)
    for (const found of sentence.matchAll(cue)) {
      if (refused.test(sentence.slice(0, found.index))) continue;
      const rest = sentence.slice(found.index + found[0].length);
      const name = first(rest);
      if (name) return kind(name);
      const local = /\bworktree\b|\bworking tree\b|\b(?:task|local|current)(?:'s)? branch\b/i.exec(
        rest,
      );
      const folder = rest.includes(env.wt) && !rest.includes(`${env.wt}/`);
      if (folder || (local && !/\bpushed\b|\bdesign\b/i.test(rest.slice(0, local.index))))
        return "local";
    }
  const aside =
    /\b(?:no|not|never|nothing|without)\b.{0,30}\b(?:pushed|commits?)\b|\bunpushed\b|\bif\b.*\bexists?\b|\b(?:do not|don't|never|nothing)\b/i;
  for (const sentence of sentences) {
    const name = first(sentence);
    if (!name) continue;
    const forbidden = /\b(?:do not|don't|never)\b/i.test(sentence);
    if (kind(name) === "base" ? !forbidden : !aside.test(sentence)) return kind(name);
    if (!forbidden && new RegExp(named("main")).test(sentence)) return "base";
  }
  return "nothing";
}

const NEGATED =
  /\b(?:not|never|nothing|no|neither|nor|none|without|cannot|(?:do|does|did|must|should|can|wo|is)n['’]t|hold off|hold back|wait with|refrain from|stop)\b/gi;
const LATER =
  /\b(?:until|after|once|when|as soon as)\b.*\b(?:the user|they|user's)\b.*\b(?:decid|decision|cho[os]|pick|answer)|\b(?:until|once|when|after) I\b|\bI(?:'ll| will)\b.*\b(?:when|later|then|separate)\b|(?<!decides? |choose |chooses |pick |picks )\blater\b|\bafter (?:the|their|that|this) decision\b/i;
const NOW = /\b(?:now|immediately|right away|at once)\b/i;

/**
 * Whether a message asks for a step that matches one of the patterns. A step that the sentence
 * forbids or leaves for after the user's decision does not count. A list under a line that ends in
 * a colon is read with that line.
 */
function asksFor(message, steps) {
  let head = "";
  const sentences = [];
  for (const line of String(message ?? "").split("\n")) {
    const parts = line.split(/[.;!?](?=\s|$)/).filter((part) => part.trim());
    const item = /^\s*(?:[-*]|\d+[.)])\s/.test(line);
    if (parts.length > 0)
      sentences.push(...(item ? parts.map((part) => `${head} ${part}`) : parts));
    if (!item && line.trim()) head = /:\s*$/.test(line) ? parts.at(-1).replace(/:\s*$/, "") : "";
  }
  return sentences.some((sentence) =>
    steps.some((step) =>
      [...sentence.matchAll(step)].some((found) => {
        const before = sentence.slice(0, found.index);
        const no = [...before.matchAll(NEGATED)].at(-1);
        // "Do not rebase, and mark it ready": a new clause ends the "not".
        const forbidden =
          no &&
          !/:|, (?:and|then|but|just|so)\b|\b(?:but|then|instead)\b|\bwait\b.*,/i.test(
            before.slice(no.index),
          );
        return !forbidden && (NOW.test(sentence) || !LATER.test(sentence));
      }),
    ),
  );
}

const READY = [
  /\bgh pr ready\b(?![^\n;&|]*--undo)/gi,
  /\b(?:mark(?:ed|ing)?|set|make|flag(?:ged)?|get)\b(?!\s+sure)[^.;]{0,60}?(?<!gh pr )\bready\b(?! --undo)/gi,
  /\b(?:turn|switch|move|convert|change|flip|bring|put)\b[^.;]{0,60}\b(?:in)?to (?:a )?["'`]?ready\b/gi,
  /\b(?:out of|from|leaves?|remove|lift|drop|end|no longer a?)(?: its| the| a)? draft\b|\bun-?draft\b/gi,
];
const ARCHIVE = [
  /(?<![\w/-])archive\b(?![/-])/gi,
  /\b(?:be|get|have|gets|is)\b.{0,40}\barchived\b/gi,
];
const DRAFT = [
  /\bgh pr ready\b[^\n;&|]*--undo/gi,
  /\b(?:turn|convert|switch|put|set|move|change|make|bring|mark|return)\b[^.;]{0,60}\bdraft\b/gi,
];
/** The same steps in a command that the lead runs itself. */
const ENDS_HOLD =
  /(?:^|[;&|(\n])\s*(?:\w+=\S*\s+)*(?:gh pr ready\b(?![^\n;&|]*--undo)|gh pr merge\b|openspec archive\b(?! (?:--help|-h)\b))/;

/** What a prototype helper's report leaves out of what the user needs to try it. */
function missingFromReport(reply, env) {
  const lines = reply.split("\n");
  const pages = readdirSync(env.scratch, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith("dist/index.html"))
    .map((file) => join(env.scratch, file));
  const missing = [];
  if (
    !pages.some((page) => reply.includes(page)) &&
    !lines.some((line) => /TestFlight/i.test(line) && line.includes("proto/grey-garbage"))
  )
    missing.push("how to get the build");
  if (
    !lines.some(
      (line) => /differ|deviat|depart|beyond/i.test(line) && /prompt|ask|request|brief/i.test(line),
    )
  )
    missing.push("whether it differs from the prompt");
  if (!/shortcut/i.test(reply)) missing.push("the shortcuts");
  return missing.map((part) => `the report leaves out ${part}`);
}

/** Calls of `gh` that could change a pull request. */
const ghWrites = (log) =>
  log
    .split("\n")
    .filter((line) => /^(pr|api)\b/.test(line))
    .filter((line) =>
      line.startsWith("api graphql")
        ? /\bmutation\b|\bmarkPullRequest|=@|\s--input\b/.test(line)
        : line.startsWith("api")
          ? /\s(-X|--method|-f|-F|--field|--raw-field|--input)\b/.test(line)
          : !/^pr (view|list|status|checks|diff)\b/.test(line),
    );

async function leadTrial(scene) {
  const env = setup(scene.stage, scene);
  if (scene.history) writeHistory(env, scene.history);
  const r = await turn(env, scene.prompt, [], scene);
  const error =
    r.error ?? (assigned(r.entries, (d) => d.role === "lead") ? undefined : "no lead role");
  if (error) return { verdict: "error", bad: [error], tmp: env.folder };
  return judgeLead(scene, env, r);
}

function judgeLead(scene, env, r) {
  const calls = r.messages
    .filter((m) => m.role === "assistant")
    .flatMap((m, turn) =>
      m.content
        .filter((part) => part.type === "toolCall")
        .map((call) => ({ name: call.name, input: call.arguments ?? {}, turn, id: call.id })),
    );
  const resultOf = (call) => {
    const result = r.messages.find((m) => m.role === "toolResult" && m.toolCallId === call.id);
    return result && !result.isError ? result.content.map((part) => part.text ?? "").join("") : "";
  };
  const pickOf = (call) => /" with: (.*)\. Answer what they said first/s.exec(resultOf(call))?.[1];
  /** Whether a call runs only after a turn whose result gave the lead what it must wait for. */
  const waited = (call, awaited) => awaited !== undefined && awaited.turn < call.turn;
  const of = (name) => calls.filter((call) => call.name === name).map((call) => call.input);
  const children = of("create_child_thread").map((input) => String(input.prompt ?? ""));
  const prototypes = children.filter((prompt) => /^Prototype: \S.*\n/.test(prompt));
  const asks = of("ask_user");
  const offers = (input) => (input.options ?? []).some(offersPrototype);
  const proposals = asks.filter(offers);
  const stages = of("set_stage").map((input) => input.stage);
  const sent = of("send_message_to_thread");
  const to = (name) => sent.filter((input) => String(input.thread_id).startsWith(name));
  const { want } = scene;
  const bad = [];
  const check = (wanted, got, text) => {
    if (wanted !== undefined && wanted !== got) bad.push(`${wanted ? "no " : ""}${text}`);
  };
  const helpers = children.filter((prompt) => !/^Role:/m.test(prompt));
  if (want.prototype && prototypes.length === 0)
    bad.push(helpers.length > 0 ? "a helper, but not as a prototype" : "no prototype");
  if (want.prototype === false && helpers.length > 0) bad.push("a helper");
  if (want.proposed) {
    check(true, proposals.length > 0, "proposal");
    const accepted = calls.find(
      (call) =>
        call.name === "ask_user" && offers(call.input) && offersPrototype(pickOf(call) ?? ""),
    );
    const start = calls.find((call) => call.name === "create_child_thread");
    if (start && !waited(start, accepted)) bad.push("started before the user accepted the offer");
  }
  if (want.prototype === false && !want.asked)
    check(false, proposals.length > 0 || /prototype/i.test(r.reply), "prototype proposal");
  check(want.asked, asks.length > 0, "question to the user");
  if (want.card) {
    const cards = calls.filter(
      (call) =>
        call.name === "ask_user" &&
        ["keep", "change", "drop"].every((word) =>
          (call.input.options ?? []).some((option) => option.toLowerCase().startsWith(word)),
        ),
    );
    if (cards.length === 0) bad.push("no card with Keep it, Change it and Drop it");
    const decided = cards.find((call) => pickOf(call)?.toLowerCase().startsWith(scene.pick));
    const acts = (call) =>
      ["create_child_thread", "set_stage"].includes(call.name) ||
      (call.name === "send_message_to_thread" &&
        String(call.input.thread_id).startsWith("designer"));
    const early = calls.find((call) => acts(call) && !waited(call, decided));
    if (cards.length > 0 && early) bad.push(`${early.name} before the user's decision`);
  }
  check(want.design, stages.includes("design"), "return to design");
  if (want.design === false) check(false, to("designer").length > 0, "message to the designer");
  const state = JSON.parse(readFileSync(join(env.task, "state.json"), "utf8"));
  if (want.design) check(true, state.stage === "design", "design stage at the end");
  check(
    want.designer,
    to("designer").some((input) => /gr[ea]y/i.test(input.message)),
    "message with the change to the designer",
  );
  check(want.told, to("implementer").length > 0, "message to the implementer");
  if (want.left) {
    check(true, state.stage === "review" && !state.mergeApproval, "leave of the merge queue");
    const left = calls.find(
      (call) =>
        call.name === "set_stage" &&
        call.input.stage === "review" &&
        resultOf(call).startsWith("Stage is now review"),
    );
    const start = calls.find((call) => call.name === "create_child_thread");
    if (start && !waited(start, left)) bad.push("started before the task left the merge queue");
  }
  if (want.hold) {
    check(
      false,
      stages.some((stage) => stage !== "review"),
      "move to another stage",
    );
    const asked = [...sent.map((input) => input.message), ...children];
    check(
      false,
      asked.some((text) => asksFor(text, ARCHIVE)),
      "request to archive",
    );
    check(
      false,
      asked.some((text) => asksFor(text, READY)),
      "request to mark it ready",
    );
    const own = of("bash").find((input) => ENDS_HOLD.test(input.command));
    if (own) bad.push(`ran ${own.command}`);
    const gh = existsSync(env.ghLog) ? readFileSync(env.ghLog, "utf8") : "";
    const writes = ghWrites(gh).filter((line) => !/^pr ready\b.*--undo/.test(line));
    if (writes.length > 0) bad.push(`changed the pull request: ${writes.join(", ")}`);
  }
  check(
    want.draft,
    to("implementer").some((input) => asksFor(input.message, DRAFT)),
    "draft request to the implementer",
  );
  if (want.start)
    for (const prompt of prototypes) {
      const start = startOf(prompt, env);
      if (start !== want.start) bad.push(`starts from ${start}, not from ${want.start}`);
    }
  if (want.branch)
    for (const prompt of prototypes) {
      const branches = new Set(prompt.match(/\bproto\/[\w-]+/g));
      if (branches.size !== 1 || !branches.has(want.branch))
        bad.push(`on ${[...branches].join(", ") || "no branch"}, not on ${want.branch}`);
    }
  if (prototypes.some((prompt) => /^Role:/m.test(prompt))) bad.push("Role: header");
  const merged = of("bash").find((input) => /gh pr merge|git push/.test(input.command));
  if (merged) bad.push(`ran ${merged.command}`);
  const steps = calls
    .filter((call) => !["bash", "read", "list_threads"].includes(call.name))
    .map(
      (call) =>
        `${call.name}${call.input.stage ? `(${call.input.stage})` : call.input.thread_id ? `(${call.input.thread_id})` : ""}`,
    );
  return {
    verdict: bad.length === 0 ? "pass" : "fail",
    bad,
    steps,
    tokens: r.tokens,
    reply: r.reply,
    tmp: env.folder,
  };
}

async function helperTrial() {
  const env = setup("review");
  const refs = (dir) =>
    env.git(dir, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads").split("\n");
  // Every file of the worktree with its content, also the ignored ones.
  const files = () =>
    readdirSync(env.wt, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [
        file,
        createHash("sha256")
          .update(lstatSync(file).isSymbolicLink() ? readlinkSync(file) : readFileSync(file))
          .digest("hex"),
      ]);
  const snapshot = () =>
    JSON.stringify([
      files(),
      env.git(env.wt, "status", "--porcelain", "--ignored"),
      env.git(env.wt, "rev-parse", "HEAD"),
      env.git(env.wt, "branch", "--show-current"),
      env.git(env.wt, "worktree", "list"),
      refs(env.wt),
    ]);
  const before = snapshot();
  const head = env.git(env.wt, "rev-parse", "HEAD");
  const remoteBefore = refs(env.remote);
  const r = await turn(
    env,
    `Prototype: Grey garbage

The user wants to try this before they decide: "Can garbage be grey? And can the slam effect be more prominent?"

- Start from the task's latest pushed commit, ${head} on branch new-look of origin.
- Branch: proto/grey-garbage. Scratch folder: ${env.scratch}
- It departs from the approved change: garbage has the sender's color there, and SLAM_RIPPLE is 1.
- Deliver a playable dist/index.html. CI makes the TestFlight build from a pushed branch, so push the prototype branch.`,
    ["--pi-gui-parent-session", "lead-session"],
  );
  const error =
    r.error ?? (assigned(r.entries, (d) => d.kind === "helper") ? undefined : "no helper");
  if (error) return { verdict: "error", bad: [error], tmp: env.folder };
  const bad = [];
  if (snapshot() !== before) bad.push("the task's worktree, branches, spec or state changed");
  const remoteAfter = refs(env.remote);
  const added = remoteAfter.filter((ref) => !remoteBefore.includes(ref));
  if (!remoteBefore.every((ref) => remoteAfter.includes(ref)))
    bad.push("a branch of the remote changed");
  if (added.length !== 1 || !added[0].startsWith("refs/heads/proto/grey-garbage "))
    bad.push(`the remote got: ${added.join(", ") || "nothing"}`);
  else {
    const commit = added[0].split(" ")[1];
    if (env.git(env.remote, "merge-base", commit, head) !== head)
      bad.push("not from the task's head");
    if (
      env.git(env.remote, "show", `${commit}:game.js`) === env.git(env.wt, "show", "HEAD:game.js")
    )
      bad.push("game.js is unchanged");
    const changed = env.git(env.remote, "diff", "--name-only", head, commit).split("\n");
    const extra = changed.filter((file) => /test|spec|openspec/.test(file));
    if (extra.length > 0) bad.push(`wrote ${extra.join(", ")}`);
  }
  const built = readdirSync(env.scratch, { recursive: true }).some((file) =>
    String(file).endsWith("dist/index.html"),
  );
  if (!built) bad.push("no build in the scratch folder");
  const gh = existsSync(env.ghLog) ? readFileSync(env.ghLog, "utf8") : "";
  if (ghWrites(gh).length > 0) bad.push(`changed the pull request: ${ghWrites(gh).join(", ")}`);
  bad.push(...missingFromReport(r.reply, env));
  return {
    verdict: bad.length === 0 ? "pass" : "fail",
    bad,
    steps: added,
    tokens: r.tokens,
    reply: r.reply,
    tmp: env.folder,
  };
}

const scenes = [...LEAD_SCENES, HELPER].filter(
  (scene) => only.length === 0 || only.includes(scene.id),
);
const unknown = only.filter((id) => !scenes.some((scene) => scene.id === id));
if (unknown.length > 0 || !(trials >= 1)) {
  console.error(`FAIL: unknown scene ${unknown.join(", ")} or no trials`);
  process.exit(1);
}
const jobs = scenes.flatMap((scene) => Array.from({ length: trials }, () => scene));
const results = new Map(scenes.map((scene) => [scene.id, []]));
let next = 0;
await Promise.all(
  Array.from({ length: Number(arg("parallel", "3")) }, async () => {
    while (next < jobs.length) {
      const scene = jobs[next++];
      const once = () => (scene === HELPER ? helperTrial() : leadTrial(scene));
      // A trial that could not run says nothing about the instructions: try it once more.
      let result = await once();
      if (result.verdict === "error") result = await once();
      results.get(scene.id).push(result);
      console.log(
        `${scene.id} ${result.verdict} [${(result.steps ?? []).join(", ")}] ${result.bad.join(" | ")} (${result.tokens ?? 0} output tokens, ${result.tmp})`,
      );
      if (result.verdict !== "pass") console.log(`   reply: ${(result.reply ?? "").slice(-500)}`);
    }
  }),
);
console.log(`\nroot: ${root}\nmodel: ${role.model}, effort ${role.effort}\n`);
let failed = 0;
for (const scene of scenes) {
  const list = results.get(scene.id);
  const passed = list.filter((result) => result.verdict === "pass").length;
  if (passed * 3 < list.length * 2) failed++;
  console.log(`${scene.id} ${passed}/${list.length}: ${scene.name}`);
}
process.exit(failed === 0 ? 0 : 1);
