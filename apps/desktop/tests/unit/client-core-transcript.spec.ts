import { expect, test } from "@playwright/test";
import {
  applySelectedTranscriptPatch,
  type SelectedTranscriptPatch,
  type SelectedTranscriptRecord,
  type TranscriptMessage,
} from "../../contracts/desktop-state";

const row = (id: string, text = id): TranscriptMessage => ({
  kind: "message",
  id,
  role: "assistant",
  text,
  createdAt: "2026-10-13T12:00:00.000Z",
});

test("a patched transcript keeps the unchanged row objects", () => {
  const rows = Array.from({ length: 1000 }, (_, index) => row(`r${index}`));
  const record: SelectedTranscriptRecord = {
    workspaceId: "ws",
    sessionId: "live",
    transcript: rows,
  };
  const replacement = row("r500", "finished");
  const patch: SelectedTranscriptPatch = {
    workspaceId: "ws",
    sessionId: "live",
    baseLength: 1000,
    start: 500,
    deleteCount: 1,
    rows: [replacement],
  };

  const patched = applySelectedTranscriptPatch(record, patch);

  expect(patched?.transcript).toHaveLength(1000);
  patched?.transcript.forEach((patchedRow, index) => {
    if (index === 500) {
      expect(patchedRow).toBe(replacement);
    } else {
      expect(patchedRow).toBe(rows[index]);
    }
  });
});
