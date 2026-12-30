import { expect, test } from "@playwright/test";
import { buildChildCompletionNotice } from "../../electron/orchestration/child-completion-notice";
import { readThreadMessageDetails } from "@pi-gui/session-driver";
import {
  formatThreadMessage,
  parseThreadMessage,
  senderThreadId,
  summarizeThreadMessage,
  threadMessageBody,
} from "../../contracts/thread-message";

test("reads back the project and thread a cross-project message came from", () => {
  const origin = { project: 'odd "name"\nwith a line', threadId: "ws-1:session-1" };
  const text = formatThreadMessage(origin, "Run the checks.\n\nThen report.");
  expect(parseThreadMessage(text)).toEqual({
    ...origin,
    body: "Run the checks.\n\nThen report.",
  });
});

test("ordinary messages carry no project origin", () => {
  expect(parseThreadMessage("Run the checks.")).toBeNull();
  expect(parseThreadMessage('[Message from project "x"]\n\nhello')).toBeNull();
  expect(parseThreadMessage('Quote: [Message from project "a" in thread "b"]\n\nhi')).toBeNull();
});

test("origin header round-trips with and without a title", () => {
  const plain = { project: "pi-gui", threadId: "ws-1:session-1" };
  expect(formatThreadMessage(plain, "Body.")).toBe(
    '[Message from project "pi-gui" in thread "ws-1:session-1"]\n\nBody.',
  );
  expect(parseThreadMessage(formatThreadMessage(plain, "Body."))).toEqual({
    ...plain,
    body: "Body.",
  });

  const titled = { ...plain, title: 'Odd "title" \\ with\na line' };
  const text = formatThreadMessage(titled, "Body.\n\nMore.");
  expect(
    text.startsWith('[Message from project "pi-gui" in thread "ws-1:session-1" titled "'),
  ).toBe(true);
  expect(parseThreadMessage(text)).toEqual({ ...titled, body: "Body.\n\nMore." });
  expect(parseThreadMessage(text)?.title).toBe(titled.title);
});

test("the row summary names the sender and the first line", () => {
  const base = { id: "m", senderWorkspaceId: "a", senderSessionId: "b", project: "alpha" };
  const titledDetails = { ...base, kind: "message" as const, title: "T" };
  const titledText = formatThreadMessage(
    { project: "alpha", threadId: "a:b", title: "T" },
    "\n  First line  \nSecond line",
  );
  expect(summarizeThreadMessage(titledDetails, titledText)).toEqual({
    sender: "From thread T",
    preview: "First line",
  });
  // The text names another sender than the recorded details: the details decide.
  const plainDetails = { ...base, kind: "message" as const, project: "beta" };
  expect(
    summarizeThreadMessage(
      plainDetails,
      formatThreadMessage({ project: "gamma", threadId: "x:y", title: "Header title" }, "Body"),
    ).sender,
  ).toBe("From project beta");
  // The notice text says completed; the recorded status says failed.
  const notice = buildChildCompletionNotice({
    title: "Worker 2",
    childThreadId: "c-1",
    status: "completed",
    finalReply: "Done.\nStatus: completed",
  });
  const runEnded = {
    ...base,
    kind: "run-ended" as const,
    status: "failed",
    title: "Worker 2",
  };
  expect(summarizeThreadMessage(runEnded, notice)).toEqual({
    sender: "From thread Worker 2",
    preview: "Run ended: failed",
  });
});

test("a message pi-gui sent names the app as its sender", () => {
  const question = {
    id: "m1",
    kind: "message" as const,
    appSender: { kind: "workflow" as const, parentTask: "TASK-360", subtask: "TASK-360.3" },
    senderWorkspaceId: "w1",
    senderSessionId: "lead1",
  };
  const brief = {
    id: "m2",
    kind: "message" as const,
    appSender: { kind: "workflow" as const, parentTask: "TASK-360" },
    senderWorkspaceId: "w1",
    senderSessionId: "flow1",
  };
  const notice = { id: "m3", kind: "message" as const, appSender: { kind: "pi-gui" as const } };
  const text = "Question: Which DB?\nQuestion id: q1";

  expect(summarizeThreadMessage(question, text)).toEqual({
    sender: "From epic workflow TASK-360, subtask TASK-360.3",
    preview: "Question: Which DB?",
  });
  expect(threadMessageBody(question, text)).toContain("Question id: q1");
  expect(summarizeThreadMessage(brief, "Brief").sender).toBe("From epic workflow TASK-360");
  expect(summarizeThreadMessage(notice, "Notice").sender).toBe("From the app");
  expect(senderThreadId(question)).toBe("w1:lead1");
  expect(senderThreadId(brief)).toBe("w1:flow1");
  expect(senderThreadId(notice)).toBeUndefined();

  for (const details of [question, brief, notice]) {
    expect(readThreadMessageDetails(details)).toEqual(details);
  }
});
