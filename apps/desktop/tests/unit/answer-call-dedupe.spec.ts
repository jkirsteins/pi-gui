import { expect, test } from "@playwright/test";
import { sessionKey, type SessionDriverEvent } from "@pi-gui/session-driver";
import { EntryKind } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { transcriptForWindow } from "../../electron/application/app-store-utils";
import { projectTranscript } from "../../electron/remote/phone-projection";
import {
  applyTimelineEvent,
  timelineFromDriverTranscript,
} from "../../electron/conversation/app-store-timeline";

const sessionRef = { workspaceId: "workspace", sessionId: "session" };
const timestamp = "2026-10-02T10:00:00.000Z";

const call = (callId: string) => ({
  kind: "tool" as const,
  id: `tool-${callId}`,
  callId,
  toolName: "answer_subtask_question",
  status: "success" as const,
  createdAt: timestamp,
});

const entry = {
  kind: "custom" as const,
  id: "entry-1",
  customType: "workflow-answer",
  text: "Answered a question",
  toolCallId: "c1",
  createdAt: timestamp,
};

const callIds = (transcript: readonly TranscriptMessage[]) =>
  transcript.flatMap((item) => (item.kind === "tool" ? [item.callId] : []));

test("a call its entry names is left out of the window transcript only, saved and live", () => {
  const saved = timelineFromDriverTranscript([call("c1"), entry, call("c2")], new Map());
  expect(callIds(saved)).toEqual(["c1", "c2"]);
  const shown = transcriptForWindow(sessionRef, saved);
  expect(callIds(shown)).toEqual(["c2"]);
  expect(shown.map((item) => item.kind)).toEqual(["custom", "tool"]);
  const phone = projectTranscript(saved, "idle").filter((e) => e.kind === EntryKind.Tool);
  expect(phone).toHaveLength(2);

  const transcript = new Map<string, readonly TranscriptMessage[]>();
  const state: Parameters<typeof applyTimelineEvent>[2] = {
    activeAssistantMessageBySession: new Map(),
    pendingAssistantMessageBySession: new Map(),
    extensionToolLabels: () => new Map(),
    runningSinceBySession: new Map(),
    runMetricsBySession: new Map(),
  };
  const apply = (event: SessionDriverEvent) => applyTimelineEvent(transcript, event, state);
  apply({
    type: "toolStarted",
    sessionRef,
    timestamp,
    toolName: "answer_subtask_question",
    callId: "c1",
    input: {},
  });
  apply({ type: "transcriptItemAppended", sessionRef, timestamp, item: entry });
  apply({ type: "toolFinished", sessionRef, timestamp, callId: "c1", success: true });
  const live = transcript.get(sessionKey(sessionRef)) ?? [];
  expect(live.find((item) => item.kind === "tool")).toMatchObject({
    callId: "c1",
    status: "success",
  });
  expect(callIds(transcriptForWindow(sessionRef, live))).toEqual([]);
});
