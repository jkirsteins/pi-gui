import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopMcpWait } from "../../contracts/desktop-state";
import type { McpWorkspaceStatus } from "../../contracts/ipc";
import type { TimelineMcpCard, TranscriptMessage } from "../../contracts/timeline-types";
import {
  McpThreadCards,
  type McpSessionCards,
  type McpThreadCardsHost,
} from "../../electron/mcp/mcp-thread-cards";
import { NO_MCP_ATTENTION_TEXT } from "../../electron/mcp/mcp-use";
import { McpStatusOwner } from "../../electron/mcp/mcp-status-owner";

const sessionA: SessionRef = { workspaceId: "w1", sessionId: "a" };
const sessionB: SessionRef = { workspaceId: "w1", sessionId: "b" };
const sessionOther: SessionRef = { workspaceId: "w2", sessionId: "c" };

const message = (id: string): TranscriptMessage => ({
  kind: "message",
  id,
  role: "user",
  text: id,
  createdAt: "2026-01-01T00:00:00.000Z",
});

type Notify = Parameters<McpThreadCards["captureNotify"]>[1];
const notify = (level: "info" | "warning" | "error", text: string): Notify => ({
  kind: "notify",
  requestId: `n:${text}`,
  level,
  message: text,
});

function setUp(statuses: Record<string, Partial<McpWorkspaceStatus>> = {}) {
  const commands: string[] = [];
  const published: string[] = [];
  const signIns: string[] = [];
  const refreshes: string[] = [];
  const waits = new Map<string, readonly DesktopMcpWait[]>();
  const waitLog: (DesktopMcpWait | undefined)[] = [];
  const waitStarts: { readonly servers: readonly string[]; readonly listed: readonly string[] }[] =
    [];
  const state = {
    statuses,
    replies: new Map<string, "ok" | "fail" | "throw">(),
    descriptions: new Map<string, string>(),
    throwMessage: "could not run it",
  };
  const holder: { cards?: McpThreadCards } = {};
  const host: McpThreadCardsHost = {
    status: (workspaceId) => {
      const status = state.statuses[workspaceId];
      return status ? { workspaceId, checking: false, signIns: [], ...status } : undefined;
    },
    refresh: async (workspaceId, mode) => {
      refreshes.push(`${workspaceId}:${mode}`);
    },
    signIn: (workspaceId, scope, name) => {
      signIns.push(`${workspaceId}:${scope}:${name}`);
    },
    cancelSignIn: () => undefined,
    runCommand: async (sessionRef, command) => {
      commands.push(`${sessionRef.sessionId}:${command}`);
      const reply = state.replies.get(sessionRef.sessionId) ?? "ok";
      if (reply === "throw") throw new Error(state.throwMessage);
      // pi answers while the command runs, and the app's queue delivers it right after.
      const name = command.replace("/mcp reconnect ", "");
      queueMicrotask(() =>
        holder.cards?.captureNotify(
          sessionRef,
          reply === "ok"
            ? notify("info", `Reconnected to MCP server "${name}" (connected · 1 tool).`)
            : notify("error", "boom: still down"),
        ),
      );
    },
    publish: (sessionRef) => {
      published.push(sessionRef.sessionId);
    },
    descriptions: async () => state.descriptions,
    now: () => "2026-01-01T00:00:00.000Z",
    waitsChanged: (sessionRef, next) => {
      waits.set(sessionRef.sessionId, next);
      if (sessionRef.sessionId === "a") waitLog.push(next.find((wait) => wait.server === "srv"));
    },
    waitStarted: (sessionRef, servers) => {
      waitStarts.push({
        servers,
        listed: (waits.get(sessionRef.sessionId) ?? []).map((wait) => wait.server),
      });
    },
  };
  const sessions = new Map<string, McpSessionCards>();
  const cards = new McpThreadCards(host, sessions);
  holder.cards = cards;
  return {
    cards,
    sessions,
    commands,
    published,
    signIns,
    refreshes,
    state,
    waits,
    waitLog,
    waitStarts,
  };
}

const warning = (
  ...servers: { name: string; kind: "needs-auth" | "failed"; error?: string }[]
) => ({
  configLines: [] as string[],
  servers,
});

const cardsIn = (items: readonly TranscriptMessage[]) =>
  items.filter((item): item is TimelineMcpCard => item.kind === "mcp-card");

test("a card is placed in the transcript, and the same input gives the same items", () => {
  const { cards } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed", error: "e" }), {
    after: "m1",
  });
  const transcript = [message("m1"), message("m2")];
  const placed = cards.placeInto(sessionA, transcript, true);
  expect(placed.map((item) => item.id)).toEqual(["m1", "m2", expect.stringMatching(/^mcp-card:/)]);
  expect(cards.placeInto(sessionA, transcript, true)).toBe(placed);
  // Nothing on a thread without cards, not even a copy.
  expect(cards.placeInto(sessionB, transcript, true)).toBe(transcript);
});

test("an open card follows the last item and a resolved card stays where it was resolved", async () => {
  const { cards } = setUp();
  const m = [message("m1"), message("m2"), message("m3"), message("m4"), message("m5")];
  const order = (transcript: readonly TranscriptMessage[]) =>
    cards
      .placeInto(sessionA, transcript, true)
      .map((item) => (item.kind === "mcp-card" ? "card" : item.id));
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "pending");
  expect(order(m.slice(0, 2))).toEqual(["m1", "m2", "card"]);
  expect(order(m.slice(0, 4))).toEqual(["m1", "m2", "m3", "m4", "card"]);
  await cards.run(sessionA, "x", "skip");
  expect(order(m.slice(0, 4))).toEqual(["m1", "m2", "m3", "m4", "card"]);
  expect(order(m)).toEqual(["m1", "m2", "m3", "m4", "card", "m5"]);
  expect(order([...m, message("m6")])).toEqual(["m1", "m2", "m3", "m4", "card", "m5", "m6"]);
});

test("a card resolved while the thread was not published pins to the last item of the first placement that sees it", async () => {
  const { cards } = setUp();
  const m = [message("m1"), message("m2"), message("m3")];
  const order = (transcript: readonly TranscriptMessage[]) =>
    cards
      .placeInto(sessionA, transcript, true)
      .map((item) => (item.kind === "mcp-card" ? "card" : item.id));
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "pending");
  expect(order(m.slice(0, 1))).toEqual(["m1", "card"]);
  await cards.run(sessionA, "x", "skip");
  expect(order(m.slice(0, 2))).toEqual(["m1", "m2", "card"]);
  expect(order(m)).toEqual(["m1", "m2", "card", "m3"]);
});

test("a resolved card pinned after a local item stays after the item before it once that item is gone", async () => {
  const { cards } = setUp();
  const local: TranscriptMessage = { ...message("local"), kind: "activity" } as never;
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "pending");
  cards.placeInto(sessionA, [message("m1"), message("m2"), local], true);
  await cards.run(sessionA, "x", "skip");
  cards.placeInto(sessionA, [message("m1"), message("m2"), local], true);
  const order = cards
    .placeInto(sessionA, [message("m1"), message("m2"), message("m3")], true)
    .map((item) => (item.kind === "mcp-card" ? "card" : item.id));
  expect(order).toEqual(["m1", "m2", "card", "m3"]);
});

test("a card whose anchor is gone, or was never read, goes to the end", async () => {
  const { cards } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), { after: "gone" });
  cards.acceptWarning(sessionB, warning({ name: "x", kind: "failed" }), "pending");
  const transcript = [message("m1"), message("m2")];
  expect(cards.placeInto(sessionA, transcript, true).map((item) => item.kind)).toEqual([
    "message",
    "message",
    "mcp-card",
  ]);
  // Unread transcript: the end for now; once read, an open card follows the last item.
  expect(cards.placeInto(sessionB, [], false).map((item) => item.kind)).toEqual(["mcp-card"]);
  const loaded = cards.placeInto(sessionB, transcript, true);
  expect(loaded.map((item) => item.kind)).toEqual(["message", "message", "mcp-card"]);
  const later = [...transcript, message("m3")];
  expect(cards.placeInto(sessionB, later, true).map((item) => item.kind)).toEqual([
    "message",
    "message",
    "message",
    "mcp-card",
  ]);
  // A resolved card whose anchor is gone goes to the end.
  await cards.run(sessionA, "x", "skip");
  expect(cards.placeInto(sessionA, [message("n1")], true).map((item) => item.kind)).toEqual([
    "message",
    "mcp-card",
  ]);
});

test("a resolved card at the start stays before every item, and cards on one anchor keep their order", async () => {
  const { cards } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "first", kind: "failed" }), "start");
  expect(cards.placeInto(sessionA, [], true).map((item) => item.kind)).toEqual(["mcp-card"]);
  await cards.run(sessionA, "first", "skip");
  expect(cards.placeInto(sessionA, [], true).map((item) => item.kind)).toEqual(["mcp-card"]);
  expect(cards.placeInto(sessionA, [message("m1")], true).map((item) => item.kind)).toEqual([
    "mcp-card",
    "message",
  ]);

  const transcript = [message("m1")];
  cards.acceptWarning(sessionB, warning({ name: "one", kind: "failed" }), { after: "m1" });
  await cards.run(sessionB, "one", "skip");
  cards.acceptWarning(sessionB, warning({ name: "two", kind: "failed" }), { after: "m1" });
  const placed = cardsIn(cards.placeInto(sessionB, transcript, true));
  expect(placed.map((card) => card.rows.map((row) => row.name))).toEqual([["one"], ["two"]]);
});

test("a second warning joins the open card, and starts a new one after the card is resolved", async () => {
  const { cards } = setUp();
  cards.acceptWarning(
    sessionA,
    { configLines: ["config: a"], servers: [{ name: "x", kind: "failed" }] },
    "start",
  );
  cards.acceptWarning(
    sessionA,
    {
      configLines: ["config: a", "config: b"],
      servers: [
        { name: "x", kind: "failed", error: "new" },
        { name: "y", kind: "needs-auth" },
      ],
    },
    "start",
  );
  const [card] = cardsIn(cards.placeInto(sessionA, [], true));
  expect(card?.configLines).toEqual(["config: a", "config: b"]);
  expect(card?.rows.map((row) => [row.name, row.error])).toEqual([
    ["x", "new"],
    ["y", undefined],
  ]);

  await cards.run(sessionA, "x", "skip");
  await cards.run(sessionA, "y", "skip");
  cards.acceptWarning(sessionA, warning({ name: "z", kind: "failed" }), "end");
  const all = cardsIn(cards.placeInto(sessionA, [], true));
  expect(all).toHaveLength(2);
  expect(all[0]?.resolved).toBe(true);
  expect(all[1]?.rows.map((row) => row.name)).toEqual(["z"]);
});

/** Whether the thread's card is resolved; undefined when it has none. */
function resolvedOf(cards: McpThreadCards, sessionRef: SessionRef): boolean | undefined {
  return cardsIn(cards.placeInto(sessionRef, [], true))[0]?.resolved;
}

test("a thread's hint lists only its open rows with their descriptions", async () => {
  const { cards, state } = setUp();
  state.descriptions.set("oauth", "First line.\nSecond line.");
  cards.acceptWarning(
    sessionA,
    warning(
      { name: "oauth", kind: "needs-auth" },
      { name: "down", kind: "failed" },
      { name: "gone", kind: "failed" },
    ),
    "start",
  );
  await cards.run(sessionA, "gone", "skip");
  const hint = await cards.hint(sessionA);
  expect(hint).toContain("- oauth (needs sign-in): First line.");
  expect(hint).not.toContain("Second line");
  expect(hint).toContain("- down (failed to connect)\n");
  expect(hint).not.toContain("gone");
  expect(hint).not.toContain("down (failed to connect):");
  expect(hint).toContain("request_mcp_server");

  await cards.run(sessionA, "oauth", "skip");
  await cards.run(sessionA, "down", "skip");
  expect(await cards.hint(sessionA)).toBeUndefined();
  expect(await cards.hint(sessionB)).toBeUndefined();
});

test("a thread whose own reconnect fails after a sign-in shows the error, and check again settles its hold", async () => {
  const { cards, state } = setUp({
    w1: {
      servers: [
        { name: "srv", scope: "project", state: "needs-auth", toolCount: 0, usesOAuth: true },
      ],
    },
  });
  state.throwMessage = "connection closed";
  state.replies.set("a", "throw");
  cards.acceptWarning(sessionA, warning({ name: "srv", kind: "needs-auth" }), "start");
  let outcome: unknown = "pending";
  const hold = cards
    .holdForRequest(sessionA, "srv", new AbortController().signal)
    .then((answer) => {
      outcome = answer;
    });
  state.statuses.w1 = {
    servers: [{ name: "srv", scope: "project", state: "connected", toolCount: 1, usesOAuth: true }],
  };
  cards.statusChanged({ workspaceId: "w1", checking: false, signIns: [] });
  cards.signInFinished({ workspaceId: "w1", scope: "project", name: "srv", connected: true });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const card = () => cardsIn(cards.placeInto(sessionA, [], true))[0]!;
  expect(card().rows[0]).toMatchObject({
    state: "failed",
    error: "connection closed",
    holding: true,
  });
  expect(card().resolved).toBe(false);
  expect(outcome).toBe("pending");

  state.replies.set("a", "ok");
  await cards.run(sessionA, "srv", "check-again");
  await hold;
  expect(outcome).toEqual({
    text: 'MCP server "srv" is connected now. Search for its tools again with tool_search.',
  });
  expect(card().rows[0]!.state).toBe("connected");
});

test("a thread's hint reports a row whose own reconnect failed as failed to connect", async () => {
  const { cards, state } = setUp({
    w1: {
      servers: [
        { name: "srv", scope: "project", state: "needs-auth", toolCount: 0, usesOAuth: true },
      ],
    },
  });
  state.throwMessage = "connection closed";
  state.replies.set("a", "throw");
  cards.acceptWarning(sessionA, warning({ name: "srv", kind: "needs-auth" }), "start");
  state.statuses.w1 = {
    servers: [{ name: "srv", scope: "project", state: "connected", toolCount: 1, usesOAuth: true }],
  };
  cards.signInFinished({ workspaceId: "w1", scope: "project", name: "srv", connected: true });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const hint = await cards.hint(sessionA);
  expect(hint).toContain("srv (failed to connect)");
  expect(hint).not.toContain("needs sign-in");
});

test("a card is resolved once each row is connected or skipped", async () => {
  const { cards, state } = setUp({
    w1: {
      servers: [
        { name: "auth", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: true },
      ],
    },
  });
  expect(resolvedOf(cards, sessionA) ?? true).toBe(true);
  cards.acceptWarning(
    sessionA,
    warning({ name: "auth", kind: "needs-auth" }, { name: "down", kind: "failed" }),
    "start",
  );
  expect(resolvedOf(cards, sessionA)).toBe(false);

  await cards.run(sessionA, "down", "skip");
  expect(resolvedOf(cards, sessionA)).toBe(false);

  state.statuses.w1 = {
    servers: [{ name: "auth", scope: "global", state: "connected", toolCount: 1, usesOAuth: true }],
  };
  expect(resolvedOf(cards, sessionA) ?? true).toBe(true);
  const [card] = cardsIn(cards.placeInto(sessionA, [], true));
  expect(card?.resolved).toBe(true);
  expect(card?.rows.map((row) => row.state)).toEqual(["connected", "skipped"]);

  // Only the config lines: nothing to resolve.
  cards.acceptWarning(sessionB, { configLines: ["config: bad"], servers: [] }, "start");
  expect(resolvedOf(cards, sessionB) ?? true).toBe(true);
});

test("a needs-sign-in row follows the folder's sign-in, error and OAuth support", () => {
  const { cards, state } = setUp({
    w1: {
      servers: [
        { name: "auth", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: true },
      ],
    },
  });
  cards.acceptWarning(sessionA, warning({ name: "auth", kind: "needs-auth" }), "start");
  const row = () => cardsIn(cards.placeInto(sessionA, [], true))[0]!.rows[0]!;
  expect(row()).toMatchObject({ state: "needs-auth", canSignIn: true });

  state.statuses.w1 = {
    servers: [
      { name: "auth", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: true },
    ],
    signIns: [{ name: "auth", phase: "waiting", url: "https://example.com/authorize" }],
  };
  expect(row()).toMatchObject({
    state: "signing-in",
    signIn: { phase: "waiting", url: "https://example.com/authorize" },
  });

  state.statuses.w1 = {
    servers: [
      {
        name: "auth",
        scope: "global",
        state: "needs-auth",
        toolCount: 0,
        usesOAuth: true,
        error: "denied",
      },
    ],
  };
  expect(row()).toMatchObject({ state: "needs-auth", error: "denied" });

  state.statuses.w1 = {
    servers: [
      { name: "auth", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: false },
    ],
  };
  expect(row().canSignIn).toBe(false);
});

test("an unchanged card keeps its identity, a changed one is a new object", async () => {
  const { cards } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "start");
  const [first] = cardsIn(cards.placeInto(sessionA, [], true));
  expect(cardsIn(cards.placeInto(sessionA, [message("m")], true))[0]).toBe(first);
  await cards.run(sessionA, "x", "skip");
  const [second] = cardsIn(cards.placeInto(sessionA, [], true));
  expect(second).not.toBe(first);
  expect(second?.id).toBe(first?.id);
});

test("sign in starts pi's sign-in for the server in the scope pi listed it with", async () => {
  const { cards, signIns, refreshes } = setUp({
    w1: {
      servers: [
        { name: "auth", scope: "project", state: "needs-auth", toolCount: 0, usesOAuth: true },
      ],
    },
  });
  cards.acceptWarning(sessionA, warning({ name: "auth", kind: "needs-auth" }), "start");
  await cards.run(sessionA, "auth", "sign-in");
  expect(signIns).toEqual(["w1:project:auth"]);
  expect(refreshes).toEqual([]);

  // A folder pi has not listed yet is read first; a server it never lists shows why.
  const missing = setUp({});
  missing.cards.acceptWarning(sessionA, warning({ name: "auth", kind: "needs-auth" }), "start");
  await missing.cards.run(sessionA, "auth", "sign-in");
  expect(missing.refreshes).toEqual(["w1:unless-recent"]);
  expect(missing.signIns).toEqual([]);
  expect(cardsIn(missing.cards.placeInto(sessionA, [], true))[0]?.rows[0]?.error).toMatch(
    /has not listed MCP server "auth"/,
  );
});

test("check again reconnects in the thread without a toast, and a success fans out", async () => {
  const { cards, commands, refreshes } = setUp({
    w1: {
      servers: [{ name: "late", scope: "global", state: "failed", toolCount: 0, usesOAuth: false }],
    },
  });
  for (const ref of [sessionA, sessionB, sessionOther]) {
    cards.acceptWarning(
      ref,
      warning({ name: "late", kind: "failed", error: "fetch failed" }),
      "start",
    );
  }
  // A thread that skipped the server is left alone.
  cards.acceptWarning(
    { workspaceId: "w1", sessionId: "skipper" },
    warning({ name: "late", kind: "failed" }),
    "start",
  );
  await cards.run({ workspaceId: "w1", sessionId: "skipper" }, "late", "skip");

  const stateOf = (ref: SessionRef) => cardsIn(cards.placeInto(ref, [], true))[0]!.rows[0]!.state;
  expect(stateOf(sessionA)).toBe("failed");
  await cards.run(sessionA, "late", "check-again");
  expect(commands.filter((command) => command.startsWith("a:"))).toEqual(["a:/mcp reconnect late"]);
  expect(stateOf(sessionA)).toBe("connected");
  expect(refreshes).toContain("w1:check-again");

  await expect.poll(() => stateOf(sessionB)).toBe("connected");
  await expect.poll(() => stateOf(sessionOther)).toBe("connected");
  expect(commands.sort()).toEqual([
    "a:/mcp reconnect late",
    "b:/mcp reconnect late",
    "c:/mcp reconnect late",
  ]);
});

test("a project server's check reaches only the same folder", async () => {
  const { cards, commands } = setUp({
    w1: {
      servers: [
        { name: "late", scope: "project", state: "failed", toolCount: 0, usesOAuth: false },
      ],
    },
  });
  for (const ref of [sessionA, sessionB, sessionOther]) {
    cards.acceptWarning(ref, warning({ name: "late", kind: "failed" }), "start");
  }
  await cards.run(sessionA, "late", "check-again");
  await expect.poll(() => commands.length).toBe(2);
  expect(commands.sort()).toEqual(["a:/mcp reconnect late", "b:/mcp reconnect late"]);
});

test("a failed check keeps the row failed with pi's error and reaches no other thread", async () => {
  const { cards, state, commands } = setUp();
  state.replies.set("a", "fail");
  cards.acceptWarning(sessionA, warning({ name: "late", kind: "failed", error: "old" }), "start");
  cards.acceptWarning(sessionB, warning({ name: "late", kind: "failed" }), "start");
  await cards.run(sessionA, "late", "check-again");
  const row = cardsIn(cards.placeInto(sessionA, [], true))[0]!.rows[0]!;
  expect(row).toMatchObject({ state: "failed", error: "boom: still down" });
  expect(resolvedOf(cards, sessionA)).toBe(false);
  expect(commands).toEqual(["a:/mcp reconnect late"]);

  state.replies.set("a", "throw");
  await cards.run(sessionA, "late", "check-again");
  expect(cardsIn(cards.placeInto(sessionA, [], true))[0]!.rows[0]).toMatchObject({
    state: "failed",
    error: "could not run it",
  });
});

test("notices are taken only while the app's own reconnect waits for pi's answer", async () => {
  const { cards } = setUp();
  const info = notify("info", 'Reconnected to MCP server "late" (connected · 1 tool).');
  expect(cards.captureNotify(sessionA, info)).toBe(false);
  expect(cards.captureNotify(sessionA, notify("error", "something"))).toBe(false);
});

test("a finished sign-in reconnects every thread that lists the server and reads other folders", async () => {
  const { cards, commands, refreshes } = setUp({
    w1: {
      servers: [
        { name: "auth", scope: "global", state: "connected", toolCount: 1, usesOAuth: true },
      ],
    },
  });
  for (const ref of [sessionA, sessionB, sessionOther]) {
    cards.acceptWarning(ref, warning({ name: "auth", kind: "needs-auth" }), "start");
  }
  cards.acceptWarning(
    { workspaceId: "w1", sessionId: "skipper" },
    warning({ name: "auth", kind: "needs-auth" }),
    "start",
  );
  await cards.run({ workspaceId: "w1", sessionId: "skipper" }, "auth", "skip");
  cards.acceptWarning(
    { workspaceId: "w1", sessionId: "unrelated" },
    warning({ name: "other", kind: "needs-auth" }),
    "start",
  );

  cards.signInFinished({ workspaceId: "w1", scope: "global", name: "auth", connected: false });
  expect(commands).toEqual([]);

  cards.signInFinished({ workspaceId: "w1", scope: "global", name: "auth", connected: true });
  await expect.poll(() => commands.length).toBe(3);
  expect(commands.sort()).toEqual([
    "a:/mcp reconnect auth",
    "b:/mcp reconnect auth",
    "c:/mcp reconnect auth",
  ]);
  expect(refreshes).toEqual(["w2:unless-recent"]);
});

test("a thread's cards are forgotten with the thread", () => {
  const { cards, sessions } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "start");
  expect(sessions.size).toBe(1);
  cards.forget("w1:a");
  expect(sessions.size).toBe(0);
  expect(resolvedOf(cards, sessionA) ?? true).toBe(true);
});

test("a folder's status change publishes the threads in that folder", () => {
  const { cards, published } = setUp();
  cards.acceptWarning(sessionA, warning({ name: "x", kind: "failed" }), "start");
  cards.acceptWarning(sessionOther, warning({ name: "x", kind: "failed" }), "start");
  published.length = 0;
  cards.statusChanged({ workspaceId: "w2", checking: false, signIns: [] });
  expect(published).toEqual(["c"]);
});

test("a server switched off in Settings resolves its row", () => {
  const { cards, state } = setUp({
    w1: {
      servers: [
        { name: "vercel", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: true },
        { name: "down", scope: "global", state: "failed", toolCount: 0, usesOAuth: false },
      ],
    },
  });
  cards.acceptWarning(
    sessionA,
    warning({ name: "vercel", kind: "needs-auth" }, { name: "down", kind: "failed" }),
    "start",
  );
  expect(resolvedOf(cards, sessionA)).toBe(false);

  state.statuses.w1 = {
    servers: [
      {
        name: "vercel",
        scope: "global",
        origin: "bundled",
        enabled: false,
        state: "disabled",
        toolCount: 0,
        usesOAuth: false,
      },
      { name: "down", scope: "global", state: "disabled", toolCount: 0, usesOAuth: false },
    ],
  };
  expect(resolvedOf(cards, sessionA) ?? true).toBe(true);
  const [card] = cardsIn(cards.placeInto(sessionA, [], true));
  expect(card?.resolved).toBe(true);
});

test("request_mcp_server for a server with no open row or an unknown name answers at once with the current list", async () => {
  const { cards } = setUp({
    w1: {
      servers: [
        { name: "oauth", scope: "project", state: "needs-auth", toolCount: 0, usesOAuth: true },
        { name: "works", scope: "project", state: "connected", toolCount: 2, usesOAuth: false },
      ],
    },
  });
  cards.acceptWarning(sessionA, warning({ name: "oauth", kind: "needs-auth" }), "start");
  const signal = new AbortController().signal;

  const connected = await cards.holdForRequest(sessionA, "works", signal);
  expect(connected.text).toMatch(
    /^MCP server "works" does not need sign-in or a reconnect in this thread\.\n\n/,
  );
  expect(connected.text).toContain("- oauth (needs sign-in)");
  expect(connected.text).toContain("request_mcp_server");

  const unknown = await cards.holdForRequest(sessionA, "nope", signal);
  expect(unknown.text).toMatch(
    /^MCP server "nope" does not need sign-in or a reconnect in this thread\.\n\n/,
  );
  expect(unknown.text).toContain("- oauth (needs sign-in)");
  expect(unknown.text).toBe(connected.text.replace('MCP server "works"', 'MCP server "nope"'));
  for (const text of [connected.text, unknown.text]) {
    expect(text).not.toMatch(/\bconnected\b/);
    expect(text).not.toContain("no MCP server named");
  }

  const noCard = await cards.holdForRequest(sessionB, "works", signal);
  expect(noCard.text).toBe(
    `MCP server "works" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`,
  );
});

test("request_mcp_server for a skipped server says it is not available and gives the current list", async () => {
  const { cards } = setUp();
  cards.acceptWarning(
    sessionA,
    warning({ name: "gone", kind: "needs-auth" }, { name: "oauth", kind: "needs-auth" }),
    "start",
  );
  await cards.run(sessionA, "gone", "skip");
  const result = await cards.holdForRequest(sessionA, "gone", new AbortController().signal);
  expect(result.text).toContain('MCP server "gone" is not available in this thread');
  expect(result.text).toContain("- oauth (needs sign-in)");
  expect(result.text).not.toContain("- gone");
});

test("request_mcp_server gives the same answer before and after the folder's server list is read", async () => {
  const listing = Promise.withResolvers<{ stdout: string; stderr: string; exitCode: number }>();
  const owner = new McpStatusOwner(
    {
      runMcp: () => listing.promise,
      hasEnabledServers: () => true,
      oauthServers: () => [],
      publish: () => undefined,
      now: () => 1,
    },
    { staleAfterMs: 30_000 },
  );
  const cards = new McpThreadCards(
    {
      status: (workspaceId) => owner.get(workspaceId),
      refresh: (workspaceId, mode) => owner.refresh(workspaceId, mode),
      signIn: () => undefined,
      cancelSignIn: () => undefined,
      runCommand: async () => undefined,
      publish: () => undefined,
      descriptions: async () => new Map(),
      now: () => "2026-01-01T00:00:00.000Z",
      waitsChanged: () => undefined,
      waitStarted: () => undefined,
    },
    new Map(),
  );
  const signal = new AbortController().signal;
  const expected = (name: string) =>
    `MCP server "${name}" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`;
  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected("works"));
  expect((await cards.holdForRequest(sessionA, "nope", signal)).text).toBe(expected("nope"));
  listing.resolve({
    stdout: JSON.stringify({
      servers: [
        { name: "works", scope: "project", state: "connected", enabled: true, tools: ["echo"] },
      ],
      errors: [],
    }),
    stderr: "",
    exitCode: 0,
  });
  await owner.refresh(sessionA.workspaceId, "folder-shown");
  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected("works"));
  expect((await cards.holdForRequest(sessionA, "nope", signal)).text).toBe(expected("nope"));
  owner.dispose();
});

test("a wait starts once, follows its row and ends with its hold", async () => {
  const listed = (
    state: "needs-auth" | "connected" | "failed",
    extra: { readonly usesOAuth?: boolean; readonly error?: string } = {},
  ) => ({
    name: "srv",
    scope: "project" as const,
    state,
    toolCount: 0,
    usesOAuth: true,
    ...extra,
  });
  const plain = {
    name: "plain",
    scope: "project" as const,
    state: "needs-auth" as const,
    toolCount: 0,
    usesOAuth: false,
  };
  const { cards, state, waits, waitLog, waitStarts } = setUp({
    w1: { servers: [listed("needs-auth"), plain] },
  });
  const status = (patch: Partial<McpWorkspaceStatus>) => {
    state.statuses.w1 = { servers: [listed("needs-auth"), plain], ...patch };
    cards.statusChanged({ workspaceId: "w1", checking: false, signIns: [] });
  };
  cards.acceptWarning(
    sessionA,
    warning(
      { name: "srv", kind: "needs-auth" },
      { name: "down", kind: "failed", error: "refused" },
      { name: "plain", kind: "needs-auth" },
    ),
    "start",
  );
  const signal = new AbortController().signal;
  const call = () => cards.holdForRequest(sessionA, "srv", signal);
  const both = Promise.all([call(), call()]);
  const current = () => waits.get("a") ?? [];

  status({ signIns: [{ name: "srv", phase: "starting" }] });
  status({ servers: [listed("needs-auth", { error: "The user denied access" }), plain] });
  status({ signIns: [{ name: "srv", phase: "starting", onPhone: true }] });
  const url =
    "https://auth.test/authorize?state=s1&redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback";
  status({ signIns: [{ name: "srv", phase: "waiting", url, onPhone: true }] });
  status({ servers: [listed("connected"), plain] });
  await both;
  expect(current()).toEqual([]);

  const seen = waitLog.filter((wait): wait is DesktopMcpWait => wait !== undefined);
  const distinct = seen.filter(
    (wait, index) => JSON.stringify(wait) !== JSON.stringify(seen[index - 1]),
  );
  const { id } = distinct[0]!;
  expect(id).toMatch(/^mcp-wait:/);
  expect(distinct).toEqual([
    { id, server: "srv", state: "needs-sign-in" },
    { id, server: "srv", state: "on-mac" },
    { id, server: "srv", state: "needs-sign-in", error: "The user denied access" },
    { id, server: "srv", state: "starting" },
    {
      id,
      server: "srv",
      state: "sign-in-open",
      signIn: { url, redirect: "http://127.0.0.1:5000/callback" },
    },
    { id, server: "srv", state: "checking" },
  ]);
  expect(waitStarts).toEqual([{ servers: ["srv"], listed: ["srv"] }]);

  const down = cards.holdForRequest(sessionA, "down", signal);
  expect(current()).toEqual([
    { id: expect.stringMatching(/^mcp-wait:/), server: "down", state: "failed", error: "refused" },
  ]);
  await cards.run(sessionA, "down", "skip");
  await down;
  expect(current()).toEqual([]);

  const run = new AbortController();
  const third = cards.holdForRequest(sessionA, "plain", run.signal);
  expect(current()).toEqual([
    { id: expect.stringMatching(/^mcp-wait:/), server: "plain", state: "failed" },
  ]);
  run.abort();
  await third;
  expect(current()).toEqual([]);
});
