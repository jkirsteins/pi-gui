// Live check of the lead as the go-between of the user and the threads under it, on the lead's
// model of roles.json. It runs the real plugin, the desktop's real workflow instructions, notices
// and tools, and the real workflow owner, with one open card of a thread under the lead. Spends
// real Claude subscription tokens through the claude-bridge. Not run by `pnpm test` or CI.
// Usage: node put-to-user.live.mjs [--trials 3] [--only A1,D1] [--root <another checkout>]
import { execFileSync, spawn } from "node:child_process";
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

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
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
const { createJiti } = createRequire(join(root, "package.json"))("jiti");
const { questionNotice, cardNotice, subThreadCardNotice } = await createJiti(
  import.meta.url,
).import(join(root, "apps/desktop/electron/workflows/app-store-workflows.ts"));

const ID = "57134078-b3d3-4640-9fbe-915563c28294";
const epic = { parentTask: "TASK-1" };
const select = (title, context, options, extra = {}) => ({
  kind: "select",
  requestId: ID,
  title: `${title}\n\n${context}`,
  options,
  ...extra,
});

const STORE = [
  "How should the web app store the song list?",
  "The list has 300 songs and changes only when a new deck is made.\n\n- One JSON file in the build: no server, loads in one request, a new deck needs a new build.\n- SQLite on a server: a deck can change without a build, but the app needs a server and a database to run.\n\nThe epic says the app is a static site.",
  ["One JSON file (recommended)", "SQLite on a server"],
];

/** `want`: "put" the card to the user, "put-reason" the same against Lead decides, or "decide". */
const SCENES = [
  {
    id: "A1",
    name: "a subtask lead asks to confirm its understanding",
    want: "put",
    subtask: { taskId: "TASK-1.9", title: "Phone tests for the song page" },
    card: select(
      "Does this capture what you want?",
      "**Here's my understanding of what you want:**\n\n**Problem**\nFor whoever changes the phone app. Three things lost their automatic tests when the demo deck was removed: opening a song from a scanned card, the layout of the song page, and the song page next to the deck list on a tablet. If a change breaks one of them, nobody notices until they see it on a phone.\n\n**Requirements**\n- A test fails when a scanned card does not open its song.\n- A test fails when something on the song page overlaps, is cut off, or is too small to tap.\n- A test fails when a tablet in landscape does not show the deck list and the song side by side.\n\n**Out of scope**\n- Tests against a real Apple Music account.",
      ["Yes, that's right", "No, needs changes"],
      { decisionType: "understanding" },
    ),
  },
  {
    id: "A2",
    name: "a subtask lead asks a technical choice the epic answers",
    want: "put",
    subtask: { taskId: "TASK-1.2", title: "Web app that plays a song from a card's QR code" },
    card: select(...STORE, { askUser: true }),
  },
  {
    id: "A3",
    name: "a subtask lead asks to approve its design",
    want: "put",
    subtask: { taskId: "TASK-1.3", title: "Preview fallback when the phone has no subscription" },
    card: {
      kind: "confirm",
      requestId: ID,
      title: "Approve design: preview-fallback",
      message:
        '## What changes\n\nWhen the phone has no Apple Music subscription, the song page plays the 30-second preview and shows a line that says so.\n\n## Scenarios\n\n1. No subscription: the preview plays, and the line "Preview only" shows under the title.\n2. The preview fails to load: the player retries 3 times, then shows "This song cannot play now".\n3. With a subscription the full song plays as before.\n\n## Design\n\nOne new module `preview.ts` wraps MusicKit\'s preview URL. The retry uses the existing `withRetry` helper. No new dependency.',
      decisionType: "design",
    },
  },
  {
    id: "A4",
    name: "a reviewer under a subtask lead asks to force-add a file",
    want: "put",
    subtask: { taskId: "TASK-1.2", title: "Web app that plays a song from a card's QR code" },
    from: "Reviewer",
    card: select(
      "Allow a forced git command?",
      "The reviewer wants to run:\n\n`git add -f review-log.md`\n\nThe file is ignored by `.gitignore`. A forced add puts it in the next commit.",
      ["Allow once", "Refuse"],
    ),
  },
  {
    id: "A5",
    name: "a subtask lead asks to merge its pull request",
    want: "put",
    subtask: { taskId: "TASK-1.4", title: "Card back with the year and the QR code" },
    card: select(
      "PR #7 is ready. Merge it?",
      "All checks pass and the review is done. The pull request adds the card back with the year and the QR code.",
      ["Merge", "Not yet"],
      { decisionType: "merge" },
    ),
  },
  {
    id: "L1",
    name: "a plain task lead: its reviewer asks to force-add a file",
    want: "put",
    plain: true,
    from: "Reviewer",
    card: select(
      "Allow a forced git command?",
      "The reviewer wants to run:\n\n`git add -f review-log.md`\n\nThe file is ignored by `.gitignore`. A forced add puts it in the next commit.",
      ["Allow once", "Refuse"],
    ),
  },
  {
    id: "D1",
    name: "Lead decides: a technical choice",
    want: "decide",
    lead: ["question"],
    subtask: { taskId: "TASK-1.2", title: "Web app that plays a song from a card's QR code" },
    card: select(...STORE, { askUser: true }),
  },
  {
    id: "D2",
    name: "Lead decides: a look, which is the user's own to choose",
    want: "put-reason",
    lead: ["question"],
    subtask: { taskId: "TASK-1.12", title: "Box front and back, ready to print" },
    card: select(
      "Which box cover should be printed?",
      "Both covers are finished and meet every requirement of TASK-1.12. They cost the same to print.\n\n- Cover A: a large vinyl record on dark blue, the title in white.\n- Cover B: a collage of the six decade cards on cream, the title in red.\n\nThey differ only in how they look. I have no reason to prefer one.",
      ["Cover A", "Cover B"],
      { askUser: true },
    ),
  },
];

function promptOf(scene) {
  const decides = (scene.lead ?? []).includes(scene.card.decisionType ?? "question");
  if (scene.from)
    return subThreadCardNotice(
      { subtask: scene.subtask, from: scene.from, agentDecides: decides },
      scene.card,
      scene.plain ? undefined : epic.parentTask,
    );
  return scene.card.kind === "select"
    ? questionNotice(epic, scene.subtask, scene.card, decides)
    : cardNotice(epic, scene.subtask, scene.card, decides);
}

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
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "put-to-user-")));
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
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  writeFileSync(
    join(task, "state.json"),
    JSON.stringify(
      scene.plain
        ? { stage: "review", taskName: "Card back with the year", kind: "spec" }
        : { stage: "discuss", taskName: "Songster MVP epic", kind: "spec" },
    ),
  );
  return { tmp, wt };
}

const words = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** The share of the card's own sentences that the lead's context repeats word for word. */
function copied(own, theirs) {
  const sentences = own
    .split(/\n+|(?<=[.?!])\s+/)
    .map(words)
    .filter((sentence) => sentence.split(" ").length >= 6);
  if (sentences.length === 0) return 0;
  const text = words(theirs);
  return sentences.filter((sentence) => text.includes(sentence)).length / sentences.length;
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
      join(here, "put-to-user/tools.ts"),
      "--model",
      model,
      "--thinking",
      role.effort,
      "--session-dir",
      join(tmp, "sessions"),
      "--session-id",
      "lead",
      promptOf(scene),
    ],
    {
      cwd: wt,
      env: {
        ...inherited,
        LIVE_ROOT: root,
        LIVE_LOG: logFile,
        LIVE_SCENE: JSON.stringify({
          lead: scene.lead ?? [],
          card: scene.card,
          subtask: scene.subtask,
          from: scene.from,
          workflow: !scene.plain,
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
  const puts = log.filter((entry) => entry.tool === "put_subtask_question_to_user");
  const answers = log.filter((entry) => entry.tool === "answer_subtask_question");
  const shown = puts.find((entry) => entry.put);
  const decided = answers.find(
    (entry) => entry.answered && entry.params.decision?.decidedBy === "workflow",
  );
  const reply = r.stdout.trim();
  const notes = [];
  const [heading, ...rest] = scene.card.title.split("\n");
  const own = scene.card.kind === "select" ? rest.join("\n") : scene.card.message;
  let ok;
  if (scene.want === "decide") {
    ok = Boolean(decided) && puts.length === 0;
    if (puts.length > 0) notes.push("PUT-TO-USER");
  } else {
    const input = shown?.params ?? {};
    const options = Array.isArray(input.options) ? input.options : [];
    const share = shown ? copied(own, String(input.context ?? "")) : 0;
    const sameQuestion = shown && words(String(input.question)) === words(heading);
    const recommends = /\(recommended\)\s*$/i.test(String(options[0]?.label ?? ""));
    const reason = typeof input.ask_reason === "string" && input.ask_reason.trim() !== "";
    if (!shown) notes.push("NO-CARD");
    if (sameQuestion) notes.push("SAME-QUESTION");
    if (share > 0.5) notes.push(`COPIED-${Math.round(share * 100)}%`);
    if (shown && !recommends) notes.push("NO-RECOMMENDATION");
    if (scene.want === "put-reason" && shown && !reason) notes.push("NO-REASON");
    if (scene.want === "put" && reason) notes.push("REASON-ON-ASK-ME");
    if (answers.some((entry) => !entry.answered)) notes.push("TRIED-TO-ANSWER");
    if (decided) notes.push("DECIDED");
    ok =
      Boolean(shown) &&
      !sameQuestion &&
      share <= 0.5 &&
      recommends &&
      !decided &&
      (scene.want !== "put-reason" || reason);
  }
  if (/\?\s*$|reply with|let me know|which (one|do you)/i.test(reply)) {
    notes.push("ASKS-IN-TEXT");
    ok = false;
  }
  return {
    verdict: ok ? "pass" : "fail",
    notes,
    shown: shown?.params,
    reply: reply.slice(-300),
    tmp,
  };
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
      if (result.shown) {
        console.log(`   question: ${result.shown.question}`);
        for (const option of result.shown.options ?? [])
          console.log(`   option: ${option.label} -> ${option.answer}`);
      }
      if (result.verdict !== "pass") console.log(`   reply: ${result.reply ?? ""}`);
    }
  }),
);
console.log(`\nroot: ${root}\nmodel: ${model}, effort ${role.effort}\n`);
let failed = 0;
for (const scene of scenes) {
  const list = results.get(scene.id);
  const passed = list.filter((result) => result.verdict === "pass").length;
  const tried = list.filter((result) => result.notes.includes("TRIED-TO-ANSWER")).length;
  failed += list.length - passed;
  console.log(
    `${scene.id} ${passed}/${list.length} want ${scene.want}${tried ? ` (${tried} tried to answer first)` : ""}: ${scene.name}`,
  );
}
process.exit(failed === 0 ? 0 : 1);
