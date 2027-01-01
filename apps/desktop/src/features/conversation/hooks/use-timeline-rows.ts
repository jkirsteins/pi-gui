import { useMemo } from "react";
import { windowCore, type MessageRow } from "../../../../contracts/client-core";
import type {
  ComposerAttachment,
  DesktopAppState,
  QueuedComposerMessage,
} from "../../../../contracts/desktop-state";
import { queuedMessageActions } from "../../../../contracts/queued-message-actions";
import { openQuestionIds as openQuestions } from "../../../../contracts/workflow-cards";
import type {
  TimelineOutgoingMessage,
  TimelineTranscriptItem,
} from "../../../../contracts/timeline-types";
import type { TurnChangeSummary } from "../../../../contracts/review";
import { buildDisplayTimelineItems } from "../timeline-turns";

const NO_QUESTIONS: ReadonlySet<string> = new Set();

/** The timeline's display rows. A question whose card is open is drawn open. */
export function useTimelineRows(input: {
  readonly transcript: readonly TimelineTranscriptItem[];
  readonly running: boolean;
  readonly runningSince: string | undefined;
  readonly turnChanges: readonly TurnChangeSummary[];
  readonly snapshot: DesktopAppState | null | undefined;
}) {
  const { transcript, running, runningSince, turnChanges, snapshot } = input;
  const outgoing = useOutgoingRows(transcript, snapshot);
  const openQuestionIds = useMemo(
    () =>
      snapshot?.selectedWorkspaceId && snapshot.selectedSessionId
        ? openQuestions(snapshot, {
            workspaceId: snapshot.selectedWorkspaceId,
            sessionId: snapshot.selectedSessionId,
          })
        : NO_QUESTIONS,
    [snapshot],
  );
  const turns = useMemo(
    () =>
      buildDisplayTimelineItems(transcript, {
        openQuestionIds,
        lastTurnRunning: running,
        runningSince: running ? runningSince : undefined,
        turnChanges,
      }),
    [transcript, openQuestionIds, running, runningSince, turnChanges],
  );
  // After the turns are built: pi has not read these messages, so they are part of none.
  return useMemo(() => [...turns, ...outgoing], [turns, outgoing]);
}

/** The attachments seen in the state: main takes them out of the composer before it shows the message. */
const seenAttachments = new Map<string, ComposerAttachment>();
const MAX_REMEMBERED_ATTACHMENTS = 100;

const hostQueued = (message: QueuedComposerMessage) => ({
  id: message.id,
  mode: message.mode,
  text: message.text,
  attachmentIds: message.attachments.map((attachment) => attachment.id),
  ...queuedMessageActions(message),
});

/** What the host shows of the open thread's messages, for the core to read. */
export function hostMessages(
  snapshot: DesktopAppState | null | undefined,
  transcript: readonly TimelineTranscriptItem[] = [],
): string {
  return JSON.stringify({
    shown: transcript
      .map((item) => (item as { readonly messageId?: string }).messageId)
      .filter(Boolean),
    queued: snapshot?.queuedComposerMessages.map(hostQueued),
    started: snapshot?.startedQueuedMessages?.map(hostQueued),
    failed: snapshot?.failedMessages.map(({ id, text, reason, attachments, lost }) => ({
      id,
      text,
      reason,
      attachmentIds: attachments.map((attachment) => attachment.id),
      lost,
    })),
  });
}

/** The core's rows after the transcript, drawn with the attachments the window has seen. */
function useOutgoingRows(
  transcript: readonly TimelineTranscriptItem[],
  snapshot: DesktopAppState | null | undefined,
): readonly TimelineOutgoingMessage[] {
  snapshot?.composerAttachments.forEach((item) => seenAttachments.set(item.id, item));
  snapshot?.startedQueuedMessages?.forEach((message) =>
    message.attachments.forEach((item) => seenAttachments.set(item.id, item)),
  );
  snapshot?.queuedComposerMessages.forEach((message) =>
    message.attachments.forEach((item) => seenAttachments.set(item.id, item)),
  );
  snapshot?.failedMessages.forEach((message) =>
    message.attachments.forEach((item) => seenAttachments.set(item.id, item)),
  );
  [...seenAttachments.keys()]
    .slice(0, -MAX_REMEMBERED_ATTACHMENTS)
    .forEach((id) => seenAttachments.delete(id));

  const key = JSON.stringify(
    windowCore.messageRows(
      snapshot?.selectedWorkspaceId,
      snapshot?.selectedSessionId,
      hostMessages(snapshot, transcript),
    ),
  );
  // The rows change only when what the core answers changes.
  return useMemo(
    () =>
      (JSON.parse(key) as readonly MessageRow[]).map((row): TimelineOutgoingMessage => ({
        kind: "message",
        role: "user",
        id: row.id,
        messageId: row.id,
        text: row.text,
        createdAt: "",
        attachments: row.attachmentIds
          .map((id) => seenAttachments.get(id))
          .filter((item) => item !== undefined),
        attachmentIds: row.attachmentIds,
        answerOption: row.option,
        sendStatus: row.status,
      })),
    [key],
  );
}
