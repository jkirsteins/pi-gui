import { expect, test } from "@playwright/test";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";

const timestamp = "2026-10-24T00:00:00.000Z";

async function readThread(transcript: readonly TranscriptMessage[]): Promise<string> {
  const forbidden = (): never => {
    throw new Error("read_thread must not call this");
  };
  const host = {
    driver: { createSession: forbidden, cancelCurrentRun: forbidden },
    initialize: () => Promise.resolve(),
    orchestrationState: () => ({
      workspaces: [
        {
          id: "ws",
          name: "ws",
          path: "/ws",
          sessions: [
            { id: "parent", title: "Parent", status: "idle", updatedAt: timestamp },
            { id: "asker", title: "Asker", status: "idle", updatedAt: timestamp },
          ],
        },
      ],
      orchestrationChildren: [],
    }),
    orchestrationChildren: () => [],
    sessionFromState: (ref: { sessionId: string }) => ({
      title: ref.sessionId,
      status: "idle",
      updatedAt: timestamp,
    }),
    ensureSessionReady: () => Promise.resolve(undefined),
    transcriptFor: () => transcript,
    transcriptForKey: () => transcript,
  } as unknown as Parameters<typeof createOrchestrationOwner>[0];
  const owner = createOrchestrationOwner(host);

  const result = await owner.readThreadToolResult(
    { workspaceId: "ws", sessionId: "parent" },
    "asker",
  );
  return result.content[0]?.type === "text" ? result.content[0].text : "";
}

test("read_thread shows a question record as its first line and outcome", async () => {
  const transcript: readonly TranscriptMessage[] = [
    { kind: "message", id: "m1", role: "user", text: "Pick for me", createdAt: timestamp },
    {
      kind: "question",
      id: "question:1",
      requestId: "1",
      createdAt: timestamp,
      question: {
        kind: "select",
        title: "Pick a color\n\nThe theme needs one.",
        options: ["Red", "Blue"],
      },
      outcome: { type: "picked", option: "Blue" },
    },
    {
      kind: "question",
      id: "question:2",
      requestId: "2",
      createdAt: timestamp,
      question: { kind: "confirm", title: "Approve design: Records", message: "Summary" },
      outcome: { type: "closed" },
    },
    {
      kind: "question",
      id: "question:3",
      requestId: "3",
      createdAt: timestamp,
      question: { kind: "select", title: "Still open", options: ["x"] },
    },
  ];
  const text = await readThread(transcript);
  const lines = text.split("\n");
  expect(lines).toContain("- parent: Pick for me");
  expect(lines).toContain("- system: [question] Pick a color -> Blue");
  expect(lines).toContain(
    "- system: [question] Approve design: Records -> Closed without an answer",
  );
  expect(text).not.toContain("theme needs one");
  expect(text).not.toContain("Red");
  expect(text).not.toContain("Still open");
});

test("read_thread shows a question record as its first line and outcome, on one line when the option spans lines", async () => {
  const text = await readThread([
    {
      kind: "question",
      id: "question:1",
      requestId: "1",
      createdAt: timestamp,
      question: { kind: "select", title: "Pick a color", options: ["Blue\nSky"] },
      outcome: { type: "picked", option: "Blue\nSky" },
    },
  ]);
  const lines = text.split("\n");
  expect(lines).toContain("- system: [question] Pick a color -> Blue Sky");
  expect(lines).not.toContain("Sky");
});
