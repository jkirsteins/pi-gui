import { expect, test } from "@playwright/test";
import type { SessionTranscriptQuestion } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import {
  cutOffQuestions,
  cutOffQuestionsNotice,
} from "../../electron/conversation/cut-off-questions";

const message = (id: string, role: "user" | "assistant", text: string): TranscriptMessage => ({
  kind: "message",
  id,
  role,
  text,
  createdAt: "2026-01-01T00:00:00.000Z",
});
const q1: SessionTranscriptQuestion = {
  kind: "question",
  id: "question:q1",
  requestId: "q1",
  createdAt: "2026-01-01T00:00:00.000Z",
  question: { kind: "select", title: "Old?\n\nmore", options: ["A", "B"] },
  outcome: { type: "closed" },
};
const q2: SessionTranscriptQuestion = {
  kind: "question",
  id: "question:q2",
  requestId: "q2",
  createdAt: "2026-01-01T00:00:00.000Z",
  question: { kind: "confirm", title: "Approve design: X", message: "m" },
  outcome: { type: "closed" },
};
const transcript: TranscriptMessage[] = [
  message("m1", "user", "start"),
  q1,
  message("m2", "user", "go on"),
  q2,
  message("m3", "assistant", "waiting"),
];

test("a cut-off question is asked again only when no user message follows it", () => {
  expect(cutOffQuestions(transcript, ["q1", "q2", "q3"])).toEqual([q2]);
  expect(cutOffQuestions(transcript, [])).toEqual([]);
  expect(cutOffQuestionsNotice([q1, q2])).toBe(
    [
      "The app stopped while this thread waited for an answer, so it closed these questions (quoted as the cards showed them):",
      '- "Old?" (options: "A", "B")',
      '- "Approve design: X"',
      "The user did not answer them and did not close them. Nothing was approved or chosen. If a tool result said the user closed, declined or did not approve one of them, that result was wrong.",
      "Ask each question again now. If a tool call of yours asked it, call that tool again: ask_user for a question, set_stage for an approval, so the gate runs again and the user sees a new card. If none of your tool calls asked it, end your turn.",
    ].join("\n"),
  );
  const q3: SessionTranscriptQuestion = {
    kind: "question",
    id: "question:q3",
    requestId: "q3",
    createdAt: "2026-01-01T00:00:00.000Z",
    question: { kind: "select", title: "Pick", options: ["A\nFRAMING CANARY", "B"] },
    outcome: { type: "closed" },
  };
  const lines = cutOffQuestionsNotice([q3]).split("\n");
  expect(lines).toHaveLength(4);
  expect(lines[1]).toBe('- "Pick" (options: "A\\nFRAMING CANARY", "B")');
});
