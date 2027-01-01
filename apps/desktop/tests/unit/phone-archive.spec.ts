import { expect, test } from "@playwright/test";
import type { TaskReport } from "../../contracts/task-report";
import type { WorkflowView } from "../../contracts/workflows";
import { archiveListMessage } from "../../electron/remote/phone-archive";
import { PhoneView } from "../../electron/remote/phone-view";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const report: TaskReport = {
  workspaceId: "ws",
  sessionId: "lead",
  title: "[Done] TASK-22: Teal icon",
  project: "Project",
  startedAt: "2026-12-31T11:50:00.000Z",
  closedAt: "2026-12-31T23:38:00.000Z",
  stages: [],
  models: ["claude-opus-5-6"],
  threads: 2,
  bytes: 38_200_000_000,
  cleanup: "Deleted three simulators.",
};

function archiveState() {
  const archived = (at: string) => ({ archivedAt: at });
  const workflow = {
    id: "w",
    workspaceId: "ws",
    sessionId: "epic",
    projectWorkspaceId: "ws",
    parentTask: "TASK-20",
    parentTitle: "New look",
    concurrency: 2,
    nodes: [
      {
        taskId: "TASK-22",
        title: "Teal icon",
        ordinal: 1,
        waitsOn: [],
        status: "merged",
        lead: { workspaceId: "ws", sessionId: "lead" },
      },
    ],
  } as unknown as WorkflowView;
  return stateOf(
    [
      session("open", "Still open"),
      session("notes", "Notes on the lobby", archived("2026-12-30T09:00:00.000Z")),
      session("lead", "[Done] TASK-22: Teal icon", archived("2026-12-31T23:40:00.000Z")),
      session("worker", "Implementer: TASK-22: Teal icon", archived("2026-12-31T23:39:00.000Z")),
    ],
    {
      workflows: [workflow],
      childThreadLinks: [
        {
          parentWorkspaceId: "ws",
          parentSessionId: "lead",
          childWorkspaceId: "ws",
          childSessionId: "worker",
        },
      ],
    },
  );
}

test("the archive list holds the archived threads the user started, newest first, with their reports", () => {
  expect(archiveListMessage(archiveState(), [report])).toEqual({
    type: "archive_list",
    content: {
      tasks: [
        {
          thread: "ws:lead",
          title: "[Done] TASK-22: Teal icon",
          project: "Project",
          epic: "TASK-20: New look",
          archived_at: "2026-12-31T23:40:00.000Z",
          summary: "11 h 48 min - 38 GB",
          report: [
            "Task closed after 11 h 48 min.",
            "Models: claude-opus-5-6, in 2 threads",
            "Disk space freed: 38 GB",
          ],
          cleanup: "Deleted three simulators.",
        },
        {
          thread: "ws:notes",
          title: "Notes on the lobby",
          project: "Project",
          archived_at: "2026-12-30T09:00:00.000Z",
        },
      ],
    },
  });
});

test("the list stops at 100 threads and a report without a measured size gives its length alone", () => {
  const many = Array.from({ length: 130 }, (_, index) =>
    session(`s${index}`, `Thread ${index}`, {
      archivedAt: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString(),
    }),
  );
  const { bytes: _bytes, cleanup: _cleanup, ...rest } = report;
  const message = archiveListMessage(stateOf(many), [{ ...rest, sessionId: "s129" }]);
  expect(message.content.tasks).toHaveLength(100);
  expect(message.content.tasks![0]).toMatchObject({ thread: "ws:s129", summary: "11 h 48 min" });
  expect(message.content.tasks![0]).not.toHaveProperty("cleanup");
  expect(message.content.tasks![99]!.thread).toBe("ws:s30");
});

test("the phone's archive request is answered with the list", () => {
  const time = fakeClock();
  const fake = fakeHost(archiveState(), time.at);
  fake.taskReports.push(report);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "archive_request" });
  const answer = fake.sent.at(-1)?.message;
  expect(answer?.type).toBe("archive_list");
  if (answer?.type !== "archive_list") return;
  expect(answer.content.tasks?.map((task) => task.thread)).toEqual(["ws:lead", "ws:notes"]);
});
