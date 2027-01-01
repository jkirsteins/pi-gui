import { expect, test } from "@playwright/test";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { activityRows } from "../../contracts/thread-activity-rows";
import {
  activityExcerpt,
  activityFromTranscript,
} from "../../electron/conversation/thread-activity";
import {
  ThreadActivityOwner,
  type ThreadActivityDeps,
} from "../../electron/conversation/thread-activity-owner";

const AT = "2026-01-01T00:00:00.000Z";

let idSeq = 0;
function assistant(text: string): TranscriptMessage {
  idSeq += 1;
  return { kind: "message", role: "assistant", text, createdAt: AT, id: `a-${idSeq}` };
}
function user(text: string): TranscriptMessage {
  return { kind: "message", role: "user", text, createdAt: AT, id: "u-1" };
}
function tool(label: string, status: "running" | "success", input?: unknown): TranscriptMessage {
  return {
    kind: "tool",
    id: `t-${label}`,
    callId: `c-${label}`,
    toolName: "bash",
    status,
    label,
    createdAt: AT,
    ...(input !== undefined ? { input } : {}),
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
  let intervalMs = 0;
  const running = new Set<string>();
  const stopped = new Set<string>();
  const transcripts = new Map<string, TranscriptMessage[]>();
  const calls: Array<Deferred & { at: number; key: string }> = [];
  let changedCount = 0;
  const deps: ThreadActivityDeps = {
    now: () => now,
    setInterval: (fn, ms) => {
      tickFn = fn;
      intervalMs = ms;
      lastTickAt = now;
      return 1;
    },
    clearInterval: () => {
      tickFn = undefined;
    },
    isRunning: (key) => running.has(key),
    transcriptFor: (key) => transcripts.get(key) ?? [],
    titleFor: (key) => `Title ${key}`,
    mayAsk: (key) => !stopped.has(key),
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
    stopped,
    transcripts,
    calls,
    changed: () => changedCount,
    now: () => now,
    advance(ms: number) {
      const target = now + ms;
      while (tickFn && lastTickAt + intervalMs <= target) {
        lastTickAt += intervalMs;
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
  h.owner.runStarted("k");
  h.transcripts.set("k", [assistant("Reading the specs")]);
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
  h.owner.runStarted("k");
  h.transcripts.set("k", [assistant("start"), tool("Ran pnpm test", "running")]);
  h.advance(30_000);
  expect(h.owner.activityFor("k")?.text).toBe("Ran pnpm test");
  h.running.delete("k");
  h.owner.runEnded("k");
  expect(h.calls).toHaveLength(1);
  expect(h.calls[0]!.input.excerpt).toContain("Tool: bash");
  expect(h.calls[0]!.input.excerpt).not.toContain("Ran pnpm test");
  h.calls[0]!.resolve("  Fixed the\nflaky sidebar test.  ");
  await settle();
  const summary = { text: "Fixed the flaky sidebar test.", source: "summary" };
  expect(h.owner.activityFor("k")).toEqual(summary);
  h.advance(600_000);
  expect(h.owner.activityFor("k")).toEqual(summary);

  h.running.add("k");
  h.owner.runStarted("k");
  h.advance(15_000);
  expect(h.owner.activityFor("k")).toEqual(summary);
  h.transcripts.get("k")!.push(assistant("Looking at the next bug"));
  h.advance(15_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Looking at the next bug", source: "output" });
});

test("long run gets a summary every 3 minutes", async () => {
  const h = harness();
  h.running.add("k");
  h.owner.runStarted("k");
  h.transcripts.set("k", [tool("Ran pnpm test", "running")]);
  const answerAll = async () => {
    for (const call of h.calls) call.resolve("Running the full test suite");
    await settle();
  };
  h.advance(180_000);
  expect(h.calls).toHaveLength(1);
  await answerAll();
  h.advance(45_000);
  expect(h.owner.activityFor("k")).toEqual({
    text: "Running the full test suite",
    source: "summary",
  });
  h.advance(15_000);
  expect(h.now()).toBe(240_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Ran pnpm test", source: "output" });
  h.advance(120_000);
  await answerAll();
  h.advance(60_000);
  expect(h.now()).toBe(420_000);
  expect(h.calls.map((call) => call.at)).toEqual([180_000, 360_000]);
});

test("a new run keeps the previous summary until it has its own output", async () => {
  const h = harness();
  h.transcripts.set("k", [assistant("Old run output")]);
  h.owner.runStarted("k");
  h.owner.runEnded("k");
  h.calls[0]!.resolve("Old run summary");
  await settle();
  h.running.add("k");
  h.owner.runStarted("k");
  h.advance(15_000);
  expect(h.owner.activityFor("k")).toEqual({ text: "Old run summary", source: "summary" });
});

test("an end summary that answers after the next run started is dropped", async () => {
  const h = harness();
  h.transcripts.set("k", [assistant("Old run output")]);
  h.owner.runStarted("k");
  h.owner.runEnded("k");
  h.running.add("k");
  h.owner.runStarted("k");
  h.transcripts.get("k")!.push(assistant("New run output"));
  h.advance(15_000);
  expect(h.owner.activityFor("k")?.text).toBe("New run output");
  h.calls[0]!.resolve("Old run summary");
  await settle();
  expect(h.owner.activityFor("k")).toEqual({ text: "New run output", source: "output" });
});

test("a run end reported twice requests one summary", () => {
  const h = harness();
  h.running.add("k");
  h.owner.runStarted("k");
  h.transcripts.set("k", [tool("Ran pnpm test", "running")]);
  h.running.delete("k");
  h.owner.runEnded("k");
  h.owner.runEnded("k");
  expect(h.calls).toHaveLength(1);
});

test("excerpt holds no user text, tool input or secret", () => {
  const excerpt = activityExcerpt([
    user("my password is hunter2"),
    tool("Ran curl -H 'X-Api: zz9plural'", "success", {
      command: "curl -H 'X-Api: zz9plural' https://inputonly.example",
    }),
    assistant(
      `Using sk-live1234567890abcdefXYZ and API_TOKEN=s3cr3tvalue with ghp_abcdefghijklmnopqrstuvwxyz0123456789 and Bearer eyJhbGciOi.payload.sig and hash 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08, config {"password": "fake-demo-123"}, then Read src/app.ts`,
    ),
  ]);
  for (const text of [
    "Tool: bash",
    "Assistant: Using [redacted]",
    "API_TOKEN=[redacted]",
    "Bearer [redacted]",
    '"password": [redacted]',
    "then Read src/app.ts",
  ]) {
    expect(excerpt).toContain(text);
  }
  for (const text of [
    "hunter2",
    "curl",
    "zz9plural",
    "inputonly",
    "command",
    "fake-demo-123",
    "sk-live",
    "s3cr3tvalue",
    "ghp_",
    "eyJhbGciOi",
    "9f86d08",
  ]) {
    expect(excerpt).not.toContain(text);
  }
});

test("a quoted secret with an escaped quote is redacted whole", () => {
  const excerpt = activityExcerpt([
    assistant(JSON.stringify({ password: '"' + "synthetic-tail-456" })),
  ]);
  expect(excerpt).toBe('Assistant: {"password":[redacted]}');
  expect(excerpt).not.toContain("synthetic-tail-456");
});

test("null, empty and rejected summaries keep the line", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const h = harness();
    for (const key of ["a", "b", "c"]) {
      h.running.add(key);
      h.owner.runStarted(key);
      h.transcripts.set(key, [tool("Ran pnpm test", "running")]);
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

test("the row shows the activity line only for a thread with one, and not in the drag overlay", () => {
  const activity = { text: "Ran pnpm test", source: "output" } as const;
  expect(activityRows({ activity }, false)).toEqual([activity]);
  expect(activityRows({ activity }, true)).toEqual([]);
  expect(activityRows({}, false)).toEqual([]);
});

test("a thread stopped for its billing requests no summary", async () => {
  const h = harness();
  h.running.add("k");
  h.owner.runStarted("k");
  h.transcripts.set("k", [tool("Ran pnpm test", "running")]);
  h.stopped.add("k");
  h.running.delete("k");
  h.owner.runEnded("k");
  await settle();
  expect(h.calls).toHaveLength(0);
  expect(h.owner.activityFor("k")).toEqual({ text: "Ran pnpm test", source: "output" });

  h.stopped.delete("k");
  h.running.add("k");
  h.owner.runStarted("k");
  h.running.delete("k");
  h.owner.runEnded("k");
  await settle();
  expect(h.calls).toHaveLength(1);
});
