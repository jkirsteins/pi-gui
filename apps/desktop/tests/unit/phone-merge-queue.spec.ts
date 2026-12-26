import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  mergeQueueViews,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
} from "../../contracts/merge-queue";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { PhoneView } from "../../electron/remote/phone-view";
import { createMergeQueueOwner } from "../../electron/merge-queue/merge-queue-owner";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const T0 = "2026-12-26T10:00:00.000Z";

function record(
  name: string,
  repository: string,
  extra: Partial<MergeQueueEntryRecord> = {},
): MergeQueueEntryRecord {
  return {
    id: name,
    workspaceId: "ws",
    sessionId: name,
    path: `/wt/${name}`,
    repository,
    base: "jk",
    pr: 21,
    url: `https://github.com/${repository}/pull/21`,
    joinedAt: T0,
    step: "waiting",
    stepSince: T0,
    ...extra,
  };
}

const threads = ["a", "b", "e", "l"].map((id) => session(id, id.toUpperCase()));
const oldLane: MergeLaneRecord = {
  repository: "acme/old",
  base: "jk",
  ejectsInRow: 3,
  pausedAt: T0,
};
const titleOf = (entry: MergeQueueEntryRecord) => entry.sessionId.toUpperCase();

function snapshotOf(message: Message | undefined) {
  if (message?.type !== "state_snapshot") throw new Error("expected a snapshot");
  return message.content;
}
function changeOf(message: Message | undefined) {
  if (message?.type !== "state_change") throw new Error("expected a change");
  return message.content;
}

test("the phone view sends the merge queue and each change to it", () => {
  const time = fakeClock();
  const entries = [
    record("a", "acme/widgets", { step: "updating" }),
    record("b", "acme/widgets", { green: true }),
    record("e", "acme/widgets", { step: "fixing", fix: "ci", green: false }),
  ];
  const first = stateOf(threads, {
    revision: 1,
    mergeQueue: mergeQueueViews(entries, [{ ...oldLane }], titleOf),
  });
  const fake = fakeHost(first, time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });

  const snapshot = snapshotOf(fake.sent[0]?.message);
  expect(snapshot.merge_queue).toEqual([
    {
      id: "acme/widgets:jk",
      label: "acme/widgets into jk",
      activity: "active",
      entries: [
        {
          thread: "ws:a",
          title: "A",
          position: 1,
          head: true,
          step_text: "Updating the branch",
          step_since: T0,
        },
        {
          thread: "ws:b",
          title: "B",
          position: 2,
          head: false,
          step_text: "Waiting for its turn",
          step_since: T0,
        },
        { thread: "ws:e", title: "E", head: false, step_text: "Fixing CI", step_since: T0 },
      ],
    },
    {
      id: "acme/old:jk",
      label: "acme/old into jk",
      activity: "paused",
      paused_text: "Paused after 3 ejects in a row",
      entries: [],
    },
  ]);
  const model = buildThreadSidebarModel(first);
  const rowLine = (id: string) =>
    model.recencyOrder.find((row) => row.session.id === id)?.mergeStatus;
  const summaries = new Map(snapshot.threads.map((thread) => [thread.id, thread]));
  expect(summaries.get("ws:a")?.merge_status).toBe("Approved for merge - updating with base");
  expect(summaries.get("ws:b")?.merge_status).toBe("Approved for merge - 2 of 2 in queue");
  expect(summaries.get("ws:e")?.merge_status).toBe("Approved for merge - fixing CI");
  for (const id of ["a", "b", "e"]) {
    expect(summaries.get(`ws:${id}`)?.merge_status).toBe(rowLine(id));
  }
  expect(summaries.get("ws:l")).not.toHaveProperty("merge_status");

  time.advanceTo(10);
  const after = [
    record("b", "acme/widgets", { step: "updating" }),
    record("e", "acme/widgets", { step: "fixing", fix: "ci", green: false }),
  ];
  fake.setState(
    stateOf(threads, {
      revision: 2,
      mergeQueue: mergeQueueViews(after, [{ ...oldLane }], titleOf),
    }),
  );
  time.advanceTo(60);
  const change = changeOf(fake.sent[1]?.message);
  expect(change.merge_queue?.map((lane) => lane.id)).toEqual(["acme/widgets:jk", "acme/old:jk"]);
  expect(
    change.merge_queue?.[0]?.entries.map((entry) => [entry.thread, entry.position, entry.head]),
  ).toEqual([
    ["ws:b", 1, true],
    ["ws:e", undefined, false],
  ]);
  const changed = new Map(change.threads.map((thread) => [thread.id, thread]));
  expect(changed.get("ws:a")).not.toHaveProperty("merge_status");
  expect(changed.get("ws:b")?.merge_status).toBe("Approved for merge - updating with base");

  const renamed = threads.map((thread) =>
    thread.id === "l" ? { ...thread, title: "L2" } : thread,
  );
  fake.setState(
    stateOf(renamed, {
      revision: 3,
      mergeQueue: mergeQueueViews(after, [{ ...oldLane }], titleOf),
    }),
  );
  time.advanceTo(200);
  const quiet = changeOf(fake.sent[2]?.message);
  expect(quiet).not.toHaveProperty("merge_queue");
  expect(quiet.threads.map((thread) => thread.id)).toEqual(["ws:l"]);
});

test("phone merge queue commands take the desktop's paths", async () => {
  const time = fakeClock();
  const commands: string[] = [];
  const entries = [
    record("a", "acme/widgets", { step: "updating", pr: 21 }),
    record("b", "acme/widgets", { green: true, pr: 22 }),
  ];
  const owner = createMergeQueueOwner(
    {
      load: async () => ({
        entries,
        lanes: [{ repository: "acme/widgets", base: "jk", ejectsInRow: 0 }, { ...oldLane }],
      }),
      save: async () => undefined,
      publish: () => undefined,
      threadTitle: (ref) => ref.sessionId.toUpperCase(),
      workspacePath: () => "/wt",
      isArchived: () => false,
      isArchiving: () => false,
      taskOf: () => ({ stage: "monitor", approvedPr: 21 }),
      deliver: async () => undefined,
      runCommand: async (ref, command) => {
        commands.push(`${ref.sessionId}: ${command}`);
      },
      notifyEject: () => undefined,
    },
    { gh: async () => "{}" },
  );
  await owner.initialize();
  const fake = fakeHost(
    stateOf([...threads, session("c", "C")], { mergeQueue: owner.views() }),
    time.at,
  );
  fake.mergeQueueRoutes.leave = (ref: SessionRef) => owner.leave(ref);
  fake.mergeQueueRoutes.resume = (laneId) => owner.resume(laneId);
  const view = new PhoneView(fake.host, time.clock);
  const results = () =>
    fake.sent.flatMap((entry) =>
      entry.message.type === "command_result" ? [entry.message.content] : [],
    );
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const send = async (message: Message) => {
    view.receive(message);
    await flush();
  };

  await send({
    type: "command",
    content: { id: "c1", thread: "ws:b", action: { type: "leave_merge_queue" } },
  });
  await send({ type: "resume_merge_lane", content: { id: "c2", lane: "acme/old:jk" } });
  fake.replaceState(stateOf([...threads, session("c", "C")], { mergeQueue: owner.views() }));
  await send({
    type: "command",
    content: { id: "c3", thread: "ws:c", action: { type: "leave_merge_queue" } },
  });
  await send({ type: "resume_merge_lane", content: { id: "c4", lane: "acme/widgets:jk" } });

  expect(results()).toEqual([
    { id: "c1", ok: true },
    { id: "c2", ok: true },
    { id: "c3", ok: false, error: "This task is not in the merge queue." },
    { id: "c4", ok: false, error: "This lane is not paused." },
  ]);
  expect(commands).toEqual(["b: /lifecycle-merge-queue-left removed"]);
  const lanes = owner.views();
  expect(lanes.map((lane) => lane.id)).toEqual(["acme/widgets:jk"]);
  expect(lanes[0]!.entries.map((entry) => entry.sessionId)).toEqual(["a"]);
});

test("the phone view sends the merge queue and each change to it, a large queue within the budget", async () => {
  const time = fakeClock();
  const entries = Array.from({ length: 200 }, (_, index) =>
    record(`lead-${index}`, "acme/widgets", {
      green: true,
      pr: index + 1,
    }),
  );
  const open = threads.map((thread) => thread);
  const sessions = [...open, ...entries.map((entry) => session(entry.sessionId, "T".repeat(120)))];
  const ui = {
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs: [
      {
        kind: "select" as const,
        requestId: "q",
        title: "Which?",
        options: Array.from({ length: 16 }, (_, index) => `${index}${"o".repeat(1000)}`),
        askUser: true,
      },
    ],
  };
  const state = stateOf(sessions, {
    revision: 1,
    mergeQueue: mergeQueueViews(entries, [], (entry) => "T".repeat(120) + entry.sessionId),
    sessionExtensionUiBySession: { "ws:a": ui },
  });
  const fake = fakeHost(state, time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await new Promise((resolve) => setImmediate(resolve));
  const lanes = fake.sent.flatMap((entry) => {
    const content = entry.message.content as { merge_queue?: { entries: { thread: string }[] }[] };
    return content?.merge_queue ? [content.merge_queue] : [];
  });
  expect(lanes).toHaveLength(1);
  expect(Buffer.byteLength(JSON.stringify(lanes[0]), "utf8")).toBeLessThanOrEqual(16384);
  const kept = lanes[0]![0]!.entries.map((entry) => entry.thread);
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.length).toBeLessThan(200);
  expect(kept).toEqual(entries.slice(0, kept.length).map((entry) => `ws:${entry.sessionId}`));
  for (const entry of fake.sent) {
    expect(Buffer.byteLength(JSON.stringify(entry.message), "utf8")).toBeLessThanOrEqual(65519);
  }
});
