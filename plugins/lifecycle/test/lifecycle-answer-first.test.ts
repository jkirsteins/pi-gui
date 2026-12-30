import assert from "node:assert/strict";
import { test } from "node:test";
import { answerReplyFirst, questionTitle } from "../src/ask.ts";
import { harness } from "./support/harness.ts";

const FLAG = "pi-gui-workflow-lead";
const ASK = {
  question: "Which way?",
  context: "Two ways.",
  options: ["Lazy picker", "Eager picker"],
};
const FOLLOW_UP = { source: "interactive", streamingBehavior: "followUp" };
const STEER = { source: "interactive", streamingBehavior: "steer" };

type Pick = string | undefined;
function setup(pick: Pick, steer?: Record<string, unknown>, flags: Record<string, unknown> = {}) {
  const h = harness({
    flags,
    select: () => pick,
    onSelect: async () => {
      if (steer) await h.input("typed", steer);
    },
  });
  return h;
}

/** Starts a run and shows one card. */
async function firstCard(h: ReturnType<typeof setup>) {
  await h.agentStart();
  await h.call("ask_user", ASK);
}

function assertRefusal(reply: string, label: string) {
  const picked = label === "a" || label === "b" || label === "g";
  assert.equal(
    reply,
    answerReplyFirst("Which way?", picked ? "Lazy picker" : undefined, label !== "a" && picked),
    label,
  );
  for (const part of [
    /answer_to_reply/,
    /plain text/,
    /end your turn/,
    /Which way\?/,
    /Nothing is missing\./,
  ])
    assert.match(reply, part, label);
  assert.doesNotMatch(reply, /The user replied to your last question/, label);
  if (!picked) {
    assert.match(reply, /got a reply: the user's message\./, label);
    assert.match(
      reply,
      /If it is not in the thread yet, it reaches you when you end your turn\./,
      label,
    );
    assert.doesNotMatch(reply, /picked/, label);
    return;
  }
  assert.match(reply, /the user picked "Lazy picker"/, label);
  if (label === "a") assert.match(reply, /That pick is the whole reply\./, label);
  else {
    assert.match(reply, /also typed a message/, label);
    assert.match(
      reply,
      /If the message is not in the thread yet, it reaches you when you end your turn\./,
      label,
    );
  }
}

async function after(case_: "a" | "b" | "c" | "d" | "e" | "f" | "g") {
  const h = setup(
    case_ === "a" || case_ === "b" || case_ === "g" ? "Lazy picker" : undefined,
    case_ === "b" || case_ === "c" ? STEER : undefined,
  );
  await firstCard(h);
  if (case_ === "g") await h.input("typed", FOLLOW_UP);
  if (case_ === "d") {
    await h.input("late", { source: "interactive" });
    await h.agentStart();
  }
  if (case_ === "e") await h.input("typed", STEER);
  if (case_ === "f") {
    await h.beforeAgentStartFromThread("report");
    await h.agentStart();
    await h.input("late", { source: "interactive" });
    await h.agentStart();
  }
  return h;
}

test("every kind of reply to a card requires an answer before the next card", async () => {
  for (const case_ of ["a", "b", "c", "d", "e", "f", "g"] as const) {
    const h = await after(case_);
    const shown = h.selected.length;
    assertRefusal(await h.call("ask_user", ASK), case_);
    assertRefusal(await h.call("ask_user", { ...ASK, answer_to_reply: "  " }), case_);
    assert.equal(h.selected.length, shown, `${case_}: no card`);
  }
});

test("the refusal names the pick when a second open card is dismissed", async () => {
  let n = 0;
  const gates: Array<() => void> = [];
  const h = harness({
    select: () => (n++ === 0 ? "Lazy picker" : undefined),
    onSelect: () => new Promise<void>((r) => gates.push(r)),
  });
  await h.agentStart();
  const p1 = h.call("ask_user", { ...ASK, question: "First?" });
  const p2 = h.call("ask_user", { ...ASK, question: "Second?" });
  while (gates.length < 2) await new Promise((r) => setImmediate(r));
  gates[0]!();
  await p1;
  gates[1]!();
  await p2;
  const shown = h.selected.length;
  const reply = await h.call("ask_user", ASK);
  assert.equal(h.selected.length, shown);
  assert.equal(reply, answerReplyFirst("First?", "Lazy picker", false));
  assert.match(reply, /On your question "First\?" the user picked "Lazy picker"/);
  assert.match(reply, /That pick is the whole reply\./);
  assert.doesNotMatch(reply, /Second\?/);
  await h.input("late", { source: "interactive" });
  await h.agentStart();
  const later = h.selected.length;
  const next = await h.call("ask_user", ASK);
  assert.equal(h.selected.length, later);
  assert.equal(next, answerReplyFirst("Second?", undefined, true));
  assert.match(next, /Your question "Second\?" got a reply: the user's message\./);
  assert.doesNotMatch(next, /First\?/);
  assert.doesNotMatch(next, /picked/);
});

test("the answer to the reply is shown first on the next card", async () => {
  const h = await after("a");
  await h.call("ask_user", { ...ASK, answer_to_reply: "It costs 3 dollars." });
  const title = h.selected.at(-1)!.title;
  assert.equal(title, questionTitle("Which way?", "Two ways.", "It costs 3 dollars."));
  const at = [
    "Which way?",
    "### Answer to your reply",
    "It costs 3 dollars.",
    "---",
    "Two ways.",
  ].map((part) => title.indexOf(part));
  assert.ok(
    at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1]!)),
    title,
  );
});

test("a reply counts as answered after a card with the answer or at the end of its run", async () => {
  let picks = 0;
  const one = harness({ select: () => (picks++ === 0 ? "Lazy picker" : undefined) });
  await firstCard(one);
  await one.call("ask_user", { ...ASK, answer_to_reply: "Answer." });
  assert.doesNotMatch(await one.call("ask_user", ASK), /Nothing is missing\./);
  assert.equal(one.selected.length, 3);

  const two = setup("Lazy picker");
  await firstCard(two);
  await two.input("next", { source: "interactive" });
  await two.agentStart();
  assert.doesNotMatch(await two.call("ask_user", ASK), /Nothing is missing\./);
  assert.equal(two.selected.length, 2);
});

test("a dismissed card, a thread message, an extension message and a workflow answer are not replies", async () => {
  const dismissed = setup(undefined);
  await firstCard(dismissed);
  await dismissed.call("ask_user", ASK);
  assert.equal(dismissed.selected.length, 2);

  const thread = setup(undefined);
  await firstCard(thread);
  await thread.beforeAgentStartFromThread("report");
  await thread.agentStart();
  await thread.call("ask_user", ASK);
  assert.equal(thread.selected.length, 2);

  const extension = setup(undefined);
  await firstCard(extension);
  await extension.input("note", { source: "extension" });
  await extension.agentStart();
  await extension.call("ask_user", ASK);
  assert.equal(extension.selected.length, 2);

  for (const [pick, steer] of [
    ["Lazy picker", undefined],
    [undefined, STEER],
  ] as const) {
    const wf = setup(pick, steer, { [FLAG]: "wf-1" });
    await firstCard(wf);
    await wf.call("ask_user", ASK);
    assert.equal(wf.selected.length, 2);
  }
});
