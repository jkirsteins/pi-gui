import { expect, test } from "@playwright/test";
import { ArchivePendingMarks } from "../../electron/application/archive-pending";

test("a second announcement keeps the archive request", () => {
  const marks = new ArchivePendingMarks();
  marks.announce("L", ["L"], true);
  marks.noteRequested("L");
  marks.announce("L", ["L"], true);
  marks.noteStatus("L", "idle");
  expect(marks.has("L")).toBe(true);
});

test("a run that ends before the window moves leaves no mark", () => {
  const marks = new ArchivePendingMarks();
  marks.announce("L", ["L", "W"], true);
  marks.noteStatus("L", "idle");
  expect(marks.has("L")).toBe(false);
  expect(marks.isMarked("W")).toBe(false);
});

test("a mark made while idle waits for the next run", () => {
  const marks = new ArchivePendingMarks();
  marks.announce("L", ["L"], false);
  marks.noteStatus("L", "idle");
  expect(marks.has("L")).toBe(true);
  marks.noteStatus("L", "running");
  marks.noteStatus("L", "idle");
  expect(marks.has("L")).toBe(false);
});
