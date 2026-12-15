import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { SessionExtensionUiStateRecord } from "../../contracts/desktop-state";
import { PhoneView } from "../../electron/remote/phone-view";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const idle = (title: string, id: string, hour: number) =>
  session(id, title, { updatedAt: `2026-09-21T${String(hour).padStart(2, "0")}:00:00.000Z` });

test("every subscribe gets a snapshot and changes are numbered and batched", () => {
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
  fake.setState(asking);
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
  view.dispose();
});
