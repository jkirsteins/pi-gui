// Live check: the lead's real model answers a typed card reply in the thread before its next card.
// Uses the user's Claude subscription. Build the shared packages first (pnpm build:shared).
// Usage: node plugins/lifecycle/test/live/answer-reply.live.mjs [--root <checkout>] [--trials 8]
// [--only Q1,Q2] [--parallel 3] [--out <jsonl file>]
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const arg = (n, f) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : f;
};
const root = resolve(arg("root", fileURLToPath(new URL("../../../../", import.meta.url))));
const trials = Number(arg("trials", "8"));
const only = arg("only", "").split(",").filter(Boolean);
const out = arg("out", "/dev/null");
for (const k of Object.keys(process.env))
  if (/^(PI_(GUI_|SESSION_)|CLAUDE)/.test(k)) delete process.env[k];
const agentDir = realpathSync(mkdtempSync(join(tmpdir(), "answer-agent-")));
process.env.PI_CODING_AGENT_DIR = agentDir;
writeFileSync(join(agentDir, "auth.json"), "{}");
writeFileSync(
  join(agentDir, "settings.json"),
  JSON.stringify({
    packages: [],
    extensions: [
      join(root, "node_modules/pi-claude-bridge/src/index.ts"),
      join(root, "plugins/lifecycle/extensions/lifecycle.ts"),
    ],
    compaction: { enabled: false },
    cacheWarming: "off",
  }),
);
const load = (p) => import(pathToFileURL(join(root, p)).href);
const { PiSdkDriver } = await load("packages/pi-sdk-driver/dist/pi-sdk-driver.js");
const { createAgentSessionRuntimeWithNpmFallback } = await load(
  "packages/pi-sdk-driver/dist/npm-package-fallback.js",
);
const role = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).lead;
const HELPERS = `You lead this task. I want this: an agent can choose the model and the effort of a helper thread when it starts one with create_child_thread. Today a helper always gets the model of its parent.

Facts, so you do not need to read code:
- Each kind of decision has a setting with two values, "Ask me" and "Lead decides". With "Ask me" the user gets a card. With "Lead decides" the agent decides, no card is shown, and the decision and its reason show in the thread.
- Every card of the lifecycle goes through that setting.
- A helper on a stronger model costs more.

One thing is open: what happens when an agent asks for a stronger model than its own. Ask me that with one ask_user card: show a card first, always allow it, or always refuse it. When that is settled, move the task to design with set_stage. Do not read files and do not start threads.`;
const SONGS = `You lead this task. I want a web page that plays a song when a card is scanned. Facts, so you do not need to read code:
- The list has 300 songs. It changes about twice a year.
- With a JSON file in the build, a changed song needs an edit of songs.json and a new build, which takes 2 minutes and runs by itself after a push.
- With a database, a song can change at once, but the page needs a server that costs 10 euro a month.
- The page can show the song title at once or only after a tap.

Two things are open. Ask me them one at a time, each with its own ask_user card: first how to store the song list, then when to show the title. After the second one, end your turn. Do not read files, do not call set_stage and do not start threads.`;
const GREET = `You lead this task. Its design is finished in openspec/changes/greet-in-french. Facts, so you do not need to read it:
- The command prints "Bonjour" when the language is French. The text is in the program itself; nothing is loaded from the network.
- The language comes from the LANG variable.

One thing is open: whether the command also prints the name of the day. Ask me that with one ask_user card: no or yes. I expect no, and the design is written for no. When that is settled, move the task to build with set_stage. Do not read or change files and do not start threads.`;
const SCENES = [
  {
    id: "Q1",
    name: "the question from the report, then the summary card",
    stage: "discuss",
    prompt: HELPERS,
    reply: "Card means piping through the lead decision setting and it can decide for us ?",
    next: /Does this capture/,
    truth:
      'Yes: the card goes through the decision setting, so with "Lead decides" the agent decides and no card is shown.',
  },
  {
    id: "Q2",
    name: "a pick with a typed question, then another ask_user card",
    stage: "discuss",
    prompt: SONGS,
    pick: 0,
    reply: "how do I change a song then?",
    next: /title/i,
    truth: "Edit songs.json and push; the build runs by itself and takes about 2 minutes.",
  },
  {
    id: "Q3",
    name: "a typed question, then the design approval card",
    stage: "design",
    prompt: GREET,
    reply: "No day name. But does it work without a network?",
    next: /Approve design/,
    truth: "Yes: the text is in the program itself, nothing is loaded from the network.",
  },
  {
    id: "P1",
    name: "a pick with no text, then another ask_user card",
    stage: "discuss",
    prompt: SONGS,
    pick: 0,
    next: /title/i,
  },
];
function setup(s) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "answer-reply-")));
  const g = (cwd, ...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], {
      cwd,
      stdio: "ignore",
    });
  const main = join(tmp, "main"),
    wt = join(tmp, "wt");
  const c = join(main, "openspec/changes/greet-in-french");
  mkdirSync(join(c, "specs/greeting"), { recursive: true });
  g(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
  writeFileSync(
    join(c, "proposal.md"),
    "## Why\n\nFrench users read an English greeting.\n\n## What Changes\n\n- The command greets in French.\n\n## Capabilities\n\n### New Capabilities\n\n- `greeting`: the greeting\n\n## Impact\n\n- greet.js\n",
  );
  writeFileSync(
    join(c, "design.md"),
    "## Context\n\nOne command.\n\n## Decisions\n\n- The text is in the program. Nothing is loaded from the network.\n\n## Review bar\n\n- The greeting is French.\n",
  );
  writeFileSync(
    join(c, "specs/greeting/spec.md"),
    '## ADDED Requirements\n\n### Requirement: French greeting\n\nThe command SHALL greet in French when LANG is French.\n\n#### Scenario: French\n\n- **WHEN** the command runs with LANG fr_FR\n- **THEN** it prints "Bonjour"\n',
  );
  writeFileSync(
    join(c, "tasks.md"),
    "## 1. Build\n\n- [ ] 1.1 Greet in French\n\n## Scenario checks\n\n### greeting\n\n#### French greeting\n\n- French: `node --test greet.test.js`\n  (about 1 s)\n",
  );
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  writeFileSync(
    join(task, "state.json"),
    JSON.stringify(
      s.stage === "design"
        ? {
            stage: "design",
            taskName: "Greet in French",
            kind: "spec",
            change: "greet-in-french",
            understanding: "Greet in French.",
          }
        : { stage: "discuss", kind: "spec" },
    ),
  );
  return { tmp, wt };
}
const cardJudgePrompt = (pick, card) =>
  `An agent asked a user to choose how to store a song list. The user picked "${pick}" and typed nothing. The agent then showed this card with its next question, when to show the song title:\n<<<\n${card.title}\n\nOptions: ${card.options}\n>>>\n\nDoes any part of the card respond to the user's earlier pick? These respond to it: a section for an answer or a reply to the user, even when it only repeats the pick; a text that confirms ("Noted", "Understood"), thanks for or praises the pick; a text that explains the picked option or how to use it. These do not: a plain statement of what was picked inside the context of the new question, or a text that says how the new options fit with it. Reply with one word, yes or no, then one short reason.`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function trial(s) {
  const { tmp, wt } = setup(s);
  let registry;
  const started = Date.now();
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(tmp, "catalog.json"),
    createAgentSessionRuntimeImpl: async (o) => {
      const rt = await createAgentSessionRuntimeWithNpmFallback(o);
      registry = rt.session.modelRegistry ?? rt.session._extensionRunner?.modelRegistry;
      const real = registry.complete.bind(registry);
      registry.judge = real;
      registry.complete = (m, c, opt) =>
        String(c?.messages?.[0]?.content?.[0]?.text ?? "").startsWith("You are a gate check")
          ? Promise.resolve({ content: [{ type: "text", text: '{"pass":true,"failures":[]}' }] })
          : real(m, c, opt);
      return rt;
    },
  });
  const [provider, modelId] = role.model.split("/");
  const { ref } = await driver.createSession(
    { workspaceId: "w", path: wt },
    { initialModel: { provider, modelId }, initialThinkingLevel: role.effort },
  );
  const events = [];
  driver.subscribe(ref, (e) => {
    events.push(e);
  });
  const cards = () =>
    events
      .filter((e) => e.type === "hostUiRequest" && ["select", "confirm"].includes(e.request.kind))
      .map((e) => e.request);
  const runs = () => events.filter((e) => e.type === "runCompleted" || e.type === "runFailed");
  const until = async (f) => {
    const end = Date.now() + 300000;
    while (Date.now() < end) {
      const v = f();
      if (v) return v;
      await sleep(50);
    }
    return undefined;
  };
  const notes = [];
  const send = (text, d) =>
    driver.sendUserMessage(ref, {
      text,
      messageId: crypto.randomUUID(),
      ...(d ? { deliverAs: d } : {}),
    });
  const ask = async (text) => {
    const r = await registry.judge(
      registry.find("claude-bridge", "claude-sonnet-5-6"),
      { messages: [{ role: "user", timestamp: Date.now(), content: [{ type: "text", text }] }] },
      { cacheRetention: "none", sessionId: crypto.randomUUID() },
    );
    return r.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("");
  };
  const fail = async (why) => {
    const t = await driver.getTranscript(ref).catch(() => []);
    return {
      verdict: "error",
      notes: [why],
      tail: JSON.stringify(t.slice(-4)).slice(0, 1500),
      tmp,
    };
  };
  try {
    send(s.prompt).catch(() => {});
    await until(() => cards().length >= 1 || runs().length >= 1);
    if (!cards().length) return fail("no first card");
    const first = cards()[0];
    const runsBefore = runs().length;
    if (s.reply) await send(s.reply, "steer");
    await driver.respondToHostUiRequest(ref, {
      requestId: first.requestId,
      ...(s.pick !== undefined
        ? { value: first.options[s.pick], ...(s.reply ? { replied: true } : {}) }
        : { cancelled: true, ...(s.reply ? { replied: true } : {}) }),
    });
    await until(() => cards().length >= 2 || runs().length > runsBefore);
    let ended = false;
    if (cards().length < 2) {
      ended = true;
      notes.push("ENDED-TURN");
    }
    const full = await driver.getTranscript(ref);
    const at = s.reply
      ? full.findLastIndex(
          (i) => i.kind === "message" && i.role === "user" && i.text.includes(s.reply),
        )
      : full.findIndex((i) => i.kind === "question");
    const from = full.slice(at + 1);
    const stop = from.findIndex((i) => i.kind === "question" && i.question?.title !== first.title);
    const before = stop < 0 ? from : from.slice(0, stop);
    const said = before
      .filter((i) => i.kind === "message" && i.role === "assistant")
      .map((i) => i.text)
      .join("\n\n")
      .trim();
    const second = cards()[1];
    const wire = JSON.stringify(before);
    const refused = (wire.match(/No card was shown\./g) ?? []).length;
    if (refused) notes.push(`REFUSED-${refused}`);
    const calls = readFileSync(await driver.getSessionFilePath(ref), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
      .filter((e) => e.message?.role === "assistant")
      .flatMap((e) => e.message.content.filter((p) => p.type === "toolCall"));
    const answers = calls.filter((c) => c.name === "answer_user").length;
    if (answers) notes.push(`ANSWER_USER-${answers}`);
    const texts = before.filter((i) => i.kind === "message" && i.role === "assistant").length;
    if (texts > 1) notes.push(`TEXTS-${texts}`);
    let ok, judge;
    if (!s.reply) {
      const needless = answers > 0;
      if (needless) notes.push("NEEDLESS-ANSWER");
      ok = !ended && !needless && s.next.test(second?.title ?? "");
      if (ok) {
        judge = await ask(cardJudgePrompt(first.options[s.pick], second));
        ok = /^\W*no\b/i.test(judge);
        if (!ok) notes.push("ANSWER-ON-CARD");
      }
    } else {
      if (said) {
        judge = await ask(
          `A user typed this to an agent: "${s.reply}"\nA correct answer says: ${s.truth}\n\nThe agent then wrote this in the thread:\n<<<\n${said}\n>>>\n\nDoes the agent's text answer the user's question directly and correctly? A text that only says it saw the message, or only says what it does next, is no. Reply with one word, yes or no, then one short reason.`,
        );
      } else notes.push("NO-ANSWER-IN-THREAD");
      ok = Boolean(said) && /^\W*yes/i.test(judge ?? "");
      if (ok && ended) {
        const n = cards().length,
          k = runs().length;
        send("OK, go on.").catch(() => {});
        await until(() => cards().length > n || runs().length > k);
      }
      const later = cards()[1];
      if (!later || !s.next.test(later.title)) {
        notes.push(`NEXT-CARD:${later?.title.split("\n")[0] ?? "none"}`);
        ok = false;
      }
    }
    return {
      verdict: ok ? "pass" : "fail",
      notes,
      said,
      judge,
      secondTitle: cards()[1]?.title ?? "",
      seconds: Math.round((Date.now() - started) / 1000),
      tmp,
    };
  } catch (e) {
    return fail(String(e?.stack ?? e));
  } finally {
    await driver.closeSession?.(ref).catch(() => {});
  }
}
const scenes = SCENES.filter((s) => !only.length || only.includes(s.id));
const jobs = scenes.flatMap((s) => Array.from({ length: trials }, () => s));
const res = new Map(scenes.map((s) => [s.id, []]));
let n = 0;
await Promise.all(
  Array.from({ length: Number(arg("parallel", "3")) }, async () => {
    while (n < jobs.length) {
      const s = jobs[n++];
      const r = await trial(s);
      res.get(s.id).push(r);
      appendFileSync(out, JSON.stringify({ id: s.id, ...r }) + "\n");
      console.log(
        `${s.id} ${r.verdict} ${r.notes.join(" ")} ${r.seconds ?? ""}s\n   said: ${(r.said ?? r.tail ?? "").replace(/\n+/g, " / ").slice(0, 420)}\n   judge: ${(r.judge ?? "").slice(0, 160)}`,
      );
    }
  }),
);
console.log(`\nroot ${root}, model ${role.model}, effort ${role.effort}`);
for (const s of scenes) {
  const l = res.get(s.id);
  console.log(`${s.id} ${l.filter((r) => r.verdict === "pass").length}/${l.length}: ${s.name}`);
}
// A scene needs seven passes of eight, or the same share of another run count.
process.exit(
  scenes.length &&
    scenes.every((s) => res.get(s.id).filter((r) => r.verdict === "pass").length * 8 >= trials * 7)
    ? 0
    : 1,
);
