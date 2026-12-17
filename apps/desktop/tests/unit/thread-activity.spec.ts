import { expect, test } from "@playwright/test";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { activityFromTranscript } from "../../electron/conversation/thread-activity";
import {
  ThreadActivityOwner,
  type ThreadActivityDeps,
} from "../../electron/conversation/thread-activity-owner";

const AT = "2026-01-01T00:00:00.000Z";

function assistant(text: string): TranscriptMessage {
  return { kind: "message", role: "assistant", text, createdAt: AT, id: `a-${text.length}` };
}
function user(text: string): TranscriptMessage {
  return { kind: "message", role: "user", text, createdAt: AT, id: "u-1" };
}
function tool(label: string, status: "running" | "success"): TranscriptMessage {
  return {
    kind: "tool",
    id: `t-${label}`,
    callId: `c-${label}`,
    toolName: "bash",
    status,
    label,
    createdAt: AT,
  };
}

interface Deferred {
  readonly input: { title: string; excerpt: string };
  readonly resolve: (value: string | null) => void;
  readonly reject: (error: unknown) => void;
}

function harness() {
  let now = 0;
  let tickFn: (() => void) | undefined;
  let lastTickAt = 0;
  const running = new Set<string>();
  const transcripts = new Map<string, TranscriptMessage[]>();
  const calls: Array<Deferred & { at: number; key: string }> = [];
  let changedCount = 0;
  const deps: ThreadActivityDeps = {
    now: () => now,
    setInterval: (fn) => {
      tickFn = fn;
      lastTickAt = now;
      return 1;
    },
    clearInterval: () => {
      tickFn = undefined;
    },
    isRunning: (key) => running.has(key),
    transcriptFor: (key) => transcripts.get(key) ?? [],
    titleFor: (key) => `Title ${key}`,
    summarize: (input) =>
      new Promise<string | null>((resolve, reject) => {
        calls.push({ input, resolve, reject, at: now, key: input.title.replace("Title ", "") });
      }),
    changed: () => {
      changedCount += 1;
    },
    warn: () => {},
  };
  const owner = new ThreadActivityOwner(deps);
  return {
    owner,
    running,
    transcripts,
    calls,
    changed: () => changedCount,
    now: () => now,
    advance(ms: number) {
      const target = now + ms;
      while (tickFn && lastTickAt + 15_000 <= target) {
        lastTickAt += 15_000;
        now = lastTickAt;
        tickFn();
      }
      now = target;
    },
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("activity text comes from the newest output", () => {
  const plan = assistant("Plan:\n\n  Run the   tests  ");
  expect(activityFromTranscript([plan, tool("Ran pnpm test", "running")])).toBe("Ran pnpm test");
  expect(activityFromTranscript([plan, tool("Ran pnpm test", "success")])).toBe("Run the tests");
  expect(activityFromTranscript([user("hello")])).toBeUndefined();
  expect(activityFromTranscript([assistant("a".repeat(120))])).toBe(`${"a".repeat(77)}...`);
});

test("line refreshes every 15 seconds with no model call", () => {
  const h = harness();
  h.running.add("k");
  h.transcripts.set("k", [assistant("Reading the specs")]);
  h.owner.runStarted("k");
  h.advance(15_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Reading the specs", source: "output" });
  expect(h.changed()).toBe(1);

  h.transcripts.set("k", [assistant("Reading the specs"), tool("Ran pnpm lint", "running")]);
  h.advance(14_000);
  expect(h.owner.activityFor("k")?.text).toBe("Reading the specs");
  h.advance(1_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Ran pnpm lint", source: "output" });
  expect(h.changed()).toBe(2);

  h.advance(179_000 - 30_000);
  expect(h.now()).toBe(179_000);
  expect(h.calls).toHaveLength(0);
});

test("end-of-run summary stays after the run", async () => {
  const h = harness();
  h.running.add("k");
  h.transcripts.set("k", [assistant("start"), tool("Ran pnpm test", "running")]);
  h.owner.runStarted("k");
  h.advance(30_000);
  h.running.delete("k");
  h.owner.runEnded("k");
  expect(h.calls).toHaveLength(1);
  expect(h.calls[0]!.input.excerpt).toContain("Ran pnpm test");
  h.calls[0]!.resolve("  Fixed the\nflaky sidebar test.  ");
  await settle();
  expect(h.owner.activityFor("k")).toEqual({
    text: "Fixed the flaky sidebar test.",
    source: "summary",
  });
  h.advance(600_000);
  expect(h.owner.activityFor("k")?.text).toBe("Fixed the flaky sidebar test.");

  h.running.add("k");
  h.transcripts.set("k", [assistant("Looking at the next bug")]);
  h.owner.runStarted("k");
  h.advance(15_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Looking at the next bug", source: "output" });
});

test("long run gets a summary every 3 minutes", async () => {
  const h = harness();
  h.running.add("k");
  h.transcripts.set("k", [tool("Ran pnpm test", "running")]);
  h.owner.runStarted("k");
  const answerAll = async () => {
    for (const call of h.calls) call.resolve("Running the full test suite");
    await settle();
  };
  h.advance(180_000);
  await answerAll();
  h.advance(30_000);
  expect(h.owner.activityFor("k")).toEqual({
    text: "Running the full test suite",
    source: "summary",
  });
  h.advance(45_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Ran pnpm test", source: "output" });
  h.advance(105_000);
  await answerAll();
  h.advance(60_000);
  expect(h.now()).toBe(420_000);
  expect(h.calls.map((call) => call.at)).toEqual([180_000, 360_000]);
});

test("null, empty and rejected summaries keep the line", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const h = harness();
    for (const key of ["a", "b", "c"]) {
      h.running.add(key);
      h.transcripts.set(key, [tool("Ran pnpm test", "running")]);
      h.owner.runStarted(key);
    }
    h.advance(15_000);
    for (const key of ["a", "b", "c"]) {
      h.running.delete(key);
      expect(() => h.owner.runEnded(key)).not.toThrow();
    }
    expect(h.calls).toHaveLength(3);
    h.calls[0]!.resolve(null);
    h.calls[1]!.resolve("   ");
    h.calls[2]!.reject(new Error("boom"));
    await settle();
    await settle();
    for (const key of ["a", "b", "c"]) {
      expect(h.owner.activityFor(key)).toEqual({ text: "Ran pnpm test", source: "output" });
    }
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
