import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { SessionExtensionUiStateRecord } from "../../contracts/desktop-state";
import { PhoneView } from "../../electron/remote/phone-view";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const idle = (title: string, id: string, hour: number) =>
  session(id, title, { updatedAt: `2026-09-21T${String(hour).padStart(2, "0")}:00:00.000Z` });

const flush = () => new Promise((resolve) => setImmediate(resolve));
const userRow = (text: string) =>
  ({
    kind: "message",
    id: text,
    role: "user",
    text,
    createdAt: "2026-09-21T12:00:00.000Z",
  }) as unknown as TranscriptMessage;

test("every subscribe gets a snapshot and changes are numbered and batched", async () => {
  const time = fakeClock();
  const sessions = [idle("A", "a", 13), idle("B", "b", 12), idle("C", "c", 11)];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  const view = new PhoneView(fake.host, time.clock);
  const subscribe: Message = { type: "subscribe", content: {} };

  expect(fake.sent).toEqual([]);
  view.receive(subscribe);
  expect(fake.sent.map((entry) => [entry.at, entry.message.type])).toEqual([[0, "state_snapshot"]]);
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(snapshot.content.seq).toBe(1);
  expect(snapshot.content.threads.map((thread) => thread.id)).toEqual(["ws:a", "ws:b", "ws:c"]);

  time.advanceTo(10);
  fake.setState(
    stateOf([sessions[0]!, { ...sessions[1]!, title: "B one" }, sessions[2]!], { revision: 2 }),
  );
  time.advanceTo(20);
  const renamed = [sessions[0]!, { ...sessions[1]!, title: "B two" }, sessions[2]!];
  fake.setState(stateOf(renamed, { revision: 3 }));
  time.advanceTo(49);
  expect(fake.sent).toHaveLength(1);
  time.advanceTo(50);
  expect(fake.sent).toHaveLength(2);
  expect(fake.sent[1]).toEqual({
    at: 50,
    message: {
      type: "state_change",
      content: {
        seq: 2,
        base: 1,
        threads: [
          { id: "ws:b", project_id: "ws", title: "B two", status: "idle", needs_you: false },
        ],
      },
    },
  });

  time.advanceTo(70);
  const archived = [
    renamed[0]!,
    renamed[1]!,
    { ...renamed[2]!, archivedAt: "2026-09-21T14:00:00.000Z" },
  ];
  fake.setState(stateOf(archived, { revision: 4 }));
  time.advanceTo(99);
  expect(fake.sent).toHaveLength(2);
  time.advanceTo(100);
  expect(fake.sent[2]).toEqual({
    at: 100,
    message: { type: "state_change", content: { seq: 3, base: 2, removed_threads: ["ws:c"] } },
  });

  time.advanceTo(200);
  fake.setState(stateOf(archived, { revision: 5, composerDraftSyncNonce: 9 }));
  time.advanceTo(259);
  expect(fake.sent).toHaveLength(3);

  time.advanceTo(260);
  const ui: SessionExtensionUiStateRecord = {
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs: [
      { kind: "select", requestId: "q", title: "Which?", options: ["x", "y"], askUser: true },
    ],
  };
  const asking = stateOf(archived, { revision: 6, sessionExtensionUiBySession: { "ws:b": ui } });
  fake.replaceState(asking);
  fake.emitUi({ sessionKey: "ws:b", revision: 6, ui });
  expect(fake.sent).toHaveLength(4);
  expect(fake.sent[3]).toEqual({
    at: 260,
    message: {
      type: "state_change",
      content: {
        seq: 4,
        base: 3,
        threads: [
          { id: "ws:b", project_id: "ws", title: "B two", status: "idle", needs_you: true },
        ],
      },
    },
  });

  time.advanceTo(400);
  view.receive(subscribe);
  expect(fake.sent).toHaveLength(5);
  const last = fake.sent[4]!;
  expect(last.at).toBe(400);
  if (last.message.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(last.message.content.seq).toBe(5);
  expect(last.message.content.threads.map((thread) => [thread.id, thread.title])).toEqual([
    ["ws:a", "A"],
    ["ws:b", "B two"],
  ]);

  fake.transcripts.set("ws:a", [userRow("a one")]);
  time.advanceTo(410);
  view.receive(subscribe);
  time.advanceTo(420);
  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  time.advanceTo(449);
  await flush();
  expect(fake.sent).toHaveLength(5);
  time.advanceTo(450);
  await flush();
  expect(fake.sent).toHaveLength(6);
  const shared = fake.sent[5]!.message;
  if (shared.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(shared.content.seq).toBe(6);
  expect(shared.content.transcript?.thread).toBe("ws:a");
  view.dispose();
});

test("slow, failed and returning transcript reads never leave the phone with a wrong transcript", async () => {
  const time = fakeClock();
  const sessions = [idle("A", "a", 13), idle("B", "b", 12)];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  fake.transcripts.set("ws:a", [userRow("a one")]);
  fake.transcripts.set("ws:b", [userRow("b one")]);
  let releaseB!: () => void;
  const heldB = new Promise<void>((resolve) => {
    releaseB = resolve;
  });
  let failA = false;
  const host = {
    ...fake.host,
    getThreadTranscript: async (ref: { workspaceId: string; sessionId: string }) => {
      const key = `${ref.workspaceId}:${ref.sessionId}`;
      if (key === "ws:b") await heldB;
      if (key === "ws:a" && failA) throw new Error("unreadable");
      return fake.transcripts.get(key);
    },
  };
  const view = new PhoneView(host, time.clock);
  const last = () => fake.sent[fake.sent.length - 1]!.message;
  const transcriptThread = (message: Message) =>
    message.type === "state_snapshot" ? message.content.transcript?.thread : undefined;

  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  expect(fake.sent).toHaveLength(1);

  time.advanceTo(10);
  fake.setState(stateOf([{ ...sessions[0]!, title: "A renamed" }, sessions[1]!], { revision: 2 }));
  await flush();
  time.advanceTo(20);
  view.receive({ type: "subscribe", content: { thread: "ws:b" } });
  time.advanceTo(59);
  await flush();
  expect(fake.sent).toHaveLength(1);
  time.advanceTo(60);
  releaseB();
  await flush();
  time.advanceTo(110);
  await flush();
  expect(fake.sent).toHaveLength(2);
  expect(last().type).toBe("state_snapshot");
  expect(transcriptThread(last())).toBe("ws:b");

  const archivedB = { ...sessions[1]!, archivedAt: "2026-09-21T14:00:00.000Z" };
  const renamedA = { ...sessions[0]!, title: "A renamed" };
  fake.setState(stateOf([renamedA, archivedB], { revision: 3 }));
  await flush();
  time.advanceTo(170);
  await flush();
  fake.transcripts.set("ws:b", [userRow("b changed")]);
  fake.setState(stateOf([renamedA, sessions[1]!], { revision: 4 }));
  await flush();
  time.advanceTo(230);
  await flush();
  const returned = last();
  if (returned.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(returned.content.transcript?.thread).toBe("ws:b");
  expect(returned.content.transcript?.entries.map((entry) => entry.text)).toEqual(["b changed"]);

  failA = true;
  const before = fake.sent.length;
  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  time.advanceTo(290);
  await flush();
  expect(fake.sent).toHaveLength(before + 1);
  const failed = last();
  if (failed.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(failed.content.threads.length).toBeGreaterThan(0);
  expect(failed.content.transcript).toBeUndefined();

  failA = false;
  fake.setState(stateOf([renamedA, sessions[1]!], { revision: 5 }));
  await flush();
  time.advanceTo(350);
  await flush();
  expect(fake.sent).toHaveLength(before + 2);
  expect(transcriptThread(last())).toBe("ws:a");
  view.dispose();
});
