import type { TimelineTranscriptItem, TimelineTurnMarker } from "./timeline-types";

export const MIN_WORKED_DURATION_MS = 1_000;

/** A turn starts at a user message, or at a message another thread sent. */
export function startsTurn(item: TimelineTranscriptItem | undefined): boolean {
  return (
    (item?.kind === "message" && item.role === "user") ||
    (item?.kind === "custom" && item.threadMessage !== undefined)
  );
}

/**
 * Where the "Worked for" markers go: the marker sits before the transcript item at that index.
 * Index `transcript.length` means "after the last item".
 */
export function turnMarkerPositions(
  transcript: readonly TimelineTranscriptItem[],
  lastTurnRunning: boolean,
): ReadonlyMap<number, TimelineTurnMarker> {
  const markersBefore = new Map<number, TimelineTurnMarker>();

  for (let start = 0; start < transcript.length; start += 1) {
    const prompt = transcript[start];
    if (!prompt || !startsTurn(prompt)) {
      continue;
    }

    let end = start + 1;
    while (end < transcript.length && !startsTurn(transcript[end])) {
      end += 1;
    }
    if (end === transcript.length && lastTurnRunning) {
      break;
    }

    const startMs = Date.parse(prompt.createdAt);
    if (Number.isNaN(startMs)) {
      continue;
    }

    let endMs: number | null = null;
    let finalReplyIndex: number | null = null;
    for (let index = start + 1; index < end; index += 1) {
      const item = transcript[index];
      if (!item) {
        continue;
      }
      if (item.kind === "message" && item.role === "assistant") {
        finalReplyIndex = index;
      }
      // An extension can post into the thread long after the run settled, and a keyed card
      // carries its latest write's time; a message steered into the run is already covered
      // by the reply that follows it. A shell command is the person's own, not the agent's work.
      if (
        item.kind === "custom" ||
        item.kind === "card" ||
        item.kind === "question" ||
        item.kind === "shell" ||
        item.kind === "mcp-card"
      ) {
        continue;
      }
      const itemMs = Date.parse(item.createdAt);
      if (!Number.isNaN(itemMs)) {
        endMs = endMs == null ? itemMs : Math.max(endMs, itemMs);
      }
    }

    if (endMs == null || endMs - startMs < MIN_WORKED_DURATION_MS) {
      continue;
    }

    markersBefore.set(finalReplyIndex ?? end, {
      kind: "turn-marker",
      id: `turn-marker:${prompt.id}`,
      durationMs: endMs - startMs,
    });
  }
  return markersBefore;
}
