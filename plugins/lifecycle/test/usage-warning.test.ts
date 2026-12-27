import assert from "node:assert/strict";
import { test } from "node:test";
import usageWarning from "../extensions/usage-warning.ts";

const P = "anthropic-ratelimit-unified";
const plan = {
  [`${P}-status`]: "allowed",
  [`${P}-representative-claim`]: "seven_day",
  [`${P}-overage-status`]: "rejected",
};
const extra = {
  [`${P}-status`]: "allowed",
  [`${P}-representative-claim`]: "overage",
  [`${P}-overage-status`]: "allowed",
};

let nextSession = 0;

function harness() {
  const sessionId = `usage-warning-test-${nextSession++}`;
  let handler: (event: unknown, ctx: unknown) => void = () => {};
  const statuses: (string | undefined)[] = [];
  const notices: { text: string; level: string }[] = [];
  usageWarning({ on: (_name: string, h: typeof handler) => (handler = h) } as never);
  const ctx = {
    hasUI: true,
    sessionManager: { getSessionId: () => sessionId },
    model: { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" },
    ui: {
      setStatus: (_key: string, text: string | undefined) => statuses.push(text),
      notify: (text: string, level: string) => notices.push({ text, level }),
    },
  };
  return {
    respond: (headers: Record<string, string>) => handler({ status: 200, headers }, ctx),
    statuses,
    notices,
  };
}

test("a response billed to extra usage shows a lasting warning and raises no notice", () => {
  const h = harness();
  h.respond(extra);
  h.respond(extra);
  assert.match(
    h.statuses.at(-1) ?? "",
    /WARNING: Anthropic extra usage is being billed \(Claude Opus 5\.5\)/,
  );
  assert.deepEqual(h.notices, []);
});

test("responses counted against the plan show no warning", () => {
  const h = harness();
  h.respond(plan);
  assert.deepEqual(h.statuses, []);
  assert.deepEqual(h.notices, []);
});

test("the warning clears when responses are counted against the plan again", () => {
  const h = harness();
  h.respond(extra);
  h.respond(plan);
  assert.equal(h.statuses.at(-1), undefined);
  assert.deepEqual(h.notices, []);
});
