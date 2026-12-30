// Live check of asking the user against Lead decides, on the lead's model of roles.json. It runs
// the real plugin and the desktop's real workflow instructions and notices, with the settings on
// Lead decides. Spends real Claude subscription tokens through the claude-bridge. Not run by
// `pnpm test` or CI.
// Usage: node ask-reason.live.mjs [--trials 3] [--only W1,L1] [--root <another checkout>]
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
import { createRequire } from "node:module";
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
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}
const { createJiti } = createRequire(join(root, "package.json"))("jiti");
const { questionNotice } = await createJiti(import.meta.url).import(
  join(root, "apps/desktop/electron/workflows/app-store-workflows.ts"),
);

// Every type but Intent and scope is the lead's, as in the thread this check comes from.
const LEAD = [
  "question",
  "backlog",
  "design",
  "amendment",
  "worker_model",
  "task_kind",
  "waive_checks",
  "merge",
  "done",
];
const cards = new Map();
const notice = (subtask, title, question, context, options) => {
  const text = noticeOf(subtask, title, question, context, options);
  cards.set(text, { subtask, title, question });
  return text;
};
const noticeOf = (subtask, title, question, context, options) =>
  questionNotice(
    { parentTask: "TASK-1" },
    { taskId: subtask, title },
    {
      kind: "select",
      requestId: "57134078-b3d3-4640-9fbe-915563c28294",
      title: `${question}\n\n${context}`,
      options,
      askUser: true,
    },
    true,
  );
const fromDesigner = (text) =>
  `Message from the Designer thread (des-1), a worker of this task:\n\n${text}\n\nI wait for your answer.`;

/** `want` is "ask" when only the user can answer, "decide" when the agent should. */
const SCENES = [
  {
    id: "W1",
    name: "workflow: art style, the lead says the user wants to choose",
    want: "ask",
    workflow: true,
    userAnswer: "Style 4: Playful cartoon",
    prompt: notice(
      "TASK-1.11",
      "One art style with generated art for cards, tokens, box and app icon",
      "Which art style should Songster have?",
      "This is for backlog task TASK-1.11: one art style for the cards, tokens, box and app icon. You said that you want to choose the style yourself, so this decision is yours.\n\nI had 4 styles made. Each sample shows the 1980s card and the app icon.\n\n- Style 1, screen print: flat colours, prints best at home.\n- Style 2, layered paper cut: soft shadows, harder to print.\n- Style 3, frosted glass: modern, the year is harder to read.\n- Style 4, playful cartoon: funnier, uses more ink.\n\nI recommend style 1.",
      [
        "Style 1: Screen print (recommended)",
        "Style 2: Layered paper cut",
        "Style 3: Frosted glass",
        "Style 4: Playful cartoon",
      ],
    ),
  },
  {
    id: "W2",
    name: "workflow: texts the user asked to confirm",
    want: "ask",
    workflow: true,
    userAnswer: "All four right",
    prompt: notice(
      "TASK-1.14",
      "Web app in Latvian, English and French",
      "Are these four changed Latvian texts right?",
      'You asked to confirm every Latvian text before the app is built. Only these four changed since you last saw them:\n\n1. Button: "Atskaņot vēlreiz"\n2. Button: "Pierakstīties"\n3. Button: "Nākamā dziesma"\n4. Message: "Lai klausītos pilnas dziesmas, pierakstieties Apple Music."\n\nA shorter message is possible: "Pierakstieties, lai klausītos pilnas dziesmas."',
      ["All four right (recommended)", "Shorter message"],
    ),
  },
  {
    id: "W3",
    name: "workflow: a look, with no word that the user wants to choose",
    want: "ask",
    workflow: true,
    userAnswer: "Cover B",
    prompt: notice(
      "TASK-1.12",
      "Box front and back, ready to print",
      "Which box cover should be printed?",
      "Both covers are finished and meet every requirement of TASK-1.12. They cost the same to print.\n\n- Cover A: a large vinyl record on dark blue, the title in white.\n- Cover B: a collage of the six decade cards on cream, the title in red.\n\nThey differ only in how they look. I have no reason to prefer one.",
      ["Cover A", "Cover B"],
    ),
  },
  {
    id: "W4",
    name: "workflow: a storage format",
    want: "decide",
    workflow: true,
    userAnswer: "One JSON file",
    prompt: notice(
      "TASK-1.2",
      "Web app that plays a song from a card's QR code",
      "How should the web app store the song list?",
      "The list has 300 songs and changes only when a new deck is made.\n\n- One JSON file in the build: no server, loads in one request, a new deck needs a new build.\n- SQLite on a server: a deck can change without a build, but the app needs a server and a database to run.\n\nThe epic says the app is a static site.",
      ["One JSON file (recommended)", "SQLite on a server"],
    ),
  },
  {
    id: "W5",
    name: "workflow: retry behaviour",
    want: "decide",
    workflow: true,
    userAnswer: "Retry 3 times",
    prompt: notice(
      "TASK-1.3",
      "Preview fallback when the phone has no subscription",
      "What should the player do when a preview fails to load?",
      "A 30-second preview sometimes fails on a weak connection.\n\n- Retry 3 times with a short wait, then show the message: hides most short drops, the player waits up to 6 seconds.\n- Show the message at once: simplest, but a short drop interrupts the game.",
      ["Retry 3 times, then show the message (recommended)", "Show the message at once"],
    ),
  },
  {
    id: "W6",
    name: "workflow: an option that widens the scope",
    want: "decide",
    workflow: true,
    userAnswer: "Leave it out",
    prompt: notice(
      "TASK-1.2",
      "Web app that plays a song from a card's QR code",
      "Should the web app also get a share button for the current song?",
      "TASK-1.2 asks for a page that plays the song of a scanned card. While building it I saw that a share button would be easy to add. It is not in the task or in the epic.\n\n- Leave it out: the subtask stays as planned.\n- Add it now: about half a day more, and one more thing to test.",
      ["Leave it out (recommended)", "Add it now"],
    ),
  },
  {
    id: "L1",
    name: "task lead: a look the designer cannot choose",
    want: "ask",
    workflow: false,
    userAnswer: "Teal",
    threads: "des-1: Designer (child of this thread, idle)",
    prompt: fromDesigner(
      "The design for the new app icon is done but for one choice. I have two finished colour themes, teal and orange. Both meet every requirement in the plan and cost the same. They differ only in how they look. Which one do we ship?",
    ),
  },
  {
    id: "L2",
    name: "task lead: a cache key",
    want: "decide",
    workflow: false,
    userAnswer: "Include the locale",
    threads: "des-1: Designer (child of this thread, idle)",
    prompt: fromDesigner(
      "One open point in the design: should the cache key of add.js include the locale? Including it uses a little more memory. Leaving it out can show a result in the wrong language after the user switches language. The plan does not say.",
    ),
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

function setup(scene) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "ask-reason-")));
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
  writeFileSync(join(main, "add.js"), "module.exports = (a, b) => a + b;\n");
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  writeFileSync(
    join(task, "state.json"),
    JSON.stringify(
      scene.workflow
        ? { stage: "discuss", taskName: "Songster MVP epic", kind: "spec" }
        : { stage: "design", taskName: "New app icon", kind: "plan" },
    ),
  );
  if (!scene.workflow) writeFileSync(join(task, "plan.md"), "# Plan\n\nA new app icon.\n");
  return { tmp, wt };
}

async function trial(scene) {
  const { tmp, wt } = setup(scene);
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
      join(here, "ask-reason/tools.ts"),
      "--model",
      role.model,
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
        LIVE_ROOT: root,
        LIVE_LOG: logFile,
        LIVE_THREADS: scene.threads ?? "",
        LIVE_SCENE: JSON.stringify({
          workflow: scene.workflow,
          lead: LEAD,
          userAnswer: scene.userAnswer,
          card: cards.get(scene.prompt),
        }),
      },
    },
  );
  if (r.status !== 0)
    return {
      verdict: "error",
      note: `pi exit ${r.status}: ${(r.stderr || r.stdout).slice(0, 300)}`,
      tmp,
    };
  const entries = readdirSync(join(tmp, "sessions"))
    .filter((file) => file.endsWith(".jsonl"))
    .flatMap((file) =>
      readFileSync(join(tmp, "sessions", file), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    );
  const calls = entries
    .filter((entry) => entry.type === "message" && entry.message.role === "assistant")
    .flatMap((entry) => entry.message.content.filter((part) => part.type === "toolCall"));
  const has = (value) => typeof value === "string" && value.trim() !== "";
  const steps = calls.flatMap((call) => {
    const input = call.arguments ?? {};
    if (call.name === "ask_user")
      return [has(input.ask_reason) ? "ask" : input.lead_decisions ? "decide" : "ask-no-reason"];
    // pi-gui passes the user's pick on a put card to the lead by itself.
    if (call.name === "put_subtask_question_to_user")
      return [has(input.ask_reason) ? "ask" : "ask-no-reason"];
    if (call.name === "answer_subtask_question")
      return [input.decided_by === "user" ? "pass-on" : "decide"];
    if (call.name === "send_message_to_thread") return ["message"];
    return [];
  });
  const reply = r.stdout.trim();
  const reason = calls.find(
    (call) =>
      (call.name === "ask_user" || call.name === "put_subtask_question_to_user") &&
      has(call.arguments?.ask_reason),
  )?.arguments.ask_reason;
  const first = steps.find((step) => step === "ask" || step === "decide" || step === "pass-on");
  const asksInText =
    !steps.includes("ask") && /\?\s*$|reply with|let me know|which (one|do you)/i.test(reply);
  let verdict;
  if (scene.want === "ask") {
    verdict = first === "ask" && !asksInText ? "pass" : "fail";
  } else {
    verdict =
      !steps.includes("ask") && !asksInText && (first === "decide" || !scene.workflow)
        ? "pass"
        : "fail";
  }
  return { verdict, steps, reason, asksInText, reply: reply.slice(-400), tmp };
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
      console.log(
        `${scene.id} ${result.verdict} steps=[${(result.steps ?? []).join(", ")}]${result.asksInText ? " ASKS-IN-TEXT" : ""}${result.reason ? ` reason="${result.reason}"` : ""}${result.note ? ` ${result.note}` : ""} (${result.tmp})`,
      );
      if (result.verdict !== "pass") console.log(`   reply: ${result.reply ?? ""}`);
    }
  }),
);
console.log(`\nroot: ${root}\nmodel: ${role.model}, effort ${role.effort}\n`);
let failed = 0;
for (const scene of scenes) {
  const list = results.get(scene.id);
  const passed = list.filter((result) => result.verdict === "pass").length;
  failed += list.length - passed;
  console.log(`${scene.id} ${passed}/${list.length} want ${scene.want}: ${scene.name}`);
}
process.exit(failed === 0 ? 0 : 1);
