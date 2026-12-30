import { expect, test } from "@playwright/test";
import {
  applySelectedTranscriptPatch,
  selectedTranscriptPatch,
  type SelectedTranscriptPatch,
  type SelectedTranscriptRecord,
} from "../../contracts/desktop-state";
import type { TranscriptMessage } from "../../contracts/timeline-types";

const reply =
  "Here is the plan for the change, in a few short steps.\n\n" +
  "- Read `app.rs` and find the **render** path\n- Compare the new view with the last one\n\n" +
  "```rust\nfn main() {\n    let view = core.view();\n    send(view);\n}\n```\n\n" +
  "The second paragraph explains why the compare is cheap and where it lives in the code.\n\n" +
  "The last paragraph says what the phone does with the result.";

const frames = 200;

function row(index: number, text: string): TranscriptMessage {
  return {
    kind: "message",
    id: `r${index}`,
    role: index % 2 === 0 ? "user" : "assistant",
    text,
    createdAt: "2026-12-27T12:00:00.000Z",
  };
}

function record(transcript: TranscriptMessage[]): SelectedTranscriptRecord {
  return { workspaceId: "ws", sessionId: "s", transcript };
}

test("the desktop streams a 50-row transcript through patches", () => {
  const rows = Array.from({ length: 49 }, (_, i) => row(i, i % 2 === 0 ? "Please look." : reply));
  rows.push(row(49, "Start"));
  let main = record(rows);
  let renderer: SelectedTranscriptRecord | null = main;
  let text = "Start";
  let buildMs = 0;
  let applyMs = 0;
  let patchBytes = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    text += " word";
    const next = record([...main.transcript.slice(0, 49), row(49, text)]);
    const built = performance.now();
    const patch = selectedTranscriptPatch(main, next);
    const parsed = JSON.parse(JSON.stringify(patch)) as SelectedTranscriptPatch;
    buildMs += performance.now() - built;
    patchBytes += JSON.stringify(patch).length;
    expect(parsed).toMatchObject({ start: 49, deleteCount: 1 });
    expect(parsed.rows).toHaveLength(1);
    const applied = performance.now();
    renderer = applySelectedTranscriptPatch(renderer, parsed) ?? null;
    applyMs += performance.now() - applied;
    main = next;
  }
  expect(renderer).toEqual(main);
  console.log(`patch build: ${(buildMs / frames).toFixed(4)} ms`);
  console.log(`patch apply: ${(applyMs / frames).toFixed(4)} ms`);
  console.log(`patch bytes: ${Math.round(patchBytes / frames)}`);
  console.log(`record bytes: ${JSON.stringify(main).length}`);
});
