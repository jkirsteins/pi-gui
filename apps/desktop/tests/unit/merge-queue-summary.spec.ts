import { expect, test } from "@playwright/test";
import {
  agoText,
  mergeQueueMark,
  mergeQueueSummary,
  mergeQueueViews,
  queuedForText,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
  type MergeQueueMergedRecord,
} from "../../contracts/merge-queue";

const NOW = Date.parse("2026-12-27T12:00:00.000Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const at = (msBefore: number) => new Date(NOW - msBefore).toISOString();

function entry(
  name: string,
  extra: Partial<MergeQueueEntryRecord> = {},
  repository = "acme/widgets",
): MergeQueueEntryRecord {
  return {
    id: name,
    workspaceId: name,
    sessionId: name,
    path: `/wt/${name}`,
    repository,
    base: "jk",
    pr: 21,
    url: `https://github.com/${repository}/pull/21`,
    joinedAt: at(HOUR),
    step: "waiting",
    stepSince: at(HOUR),
    ...extra,
  };
}

const views = (
  entries: MergeQueueEntryRecord[],
  lanes: MergeLaneRecord[] = [],
  titleOf: (record: MergeQueueEntryRecord) => string = (record) => `Task ${record.id}`,
) => mergeQueueViews(entries, lanes, titleOf);

const merged = (mergedAt: string): MergeQueueMergedRecord => ({
  id: "m",
  workspaceId: "m",
  sessionId: "m",
  title: "Shared client core",
  repository: "acme/widgets",
  base: "jk",
  pr: 270,
  url: "https://github.com/acme/widgets/pull/270",
  joinedAt: mergedAt,
  mergedAt,
});

test("the summary says Empty, with the last merge when there is one", () => {
  expect(mergeQueueSummary([], [], NOW)).toEqual({ text: "Empty", attention: false, count: 0 });
  expect(mergeQueueSummary([], [merged(at(4 * HOUR))], NOW)).toEqual({
    text: "Empty - last merge 4 h ago",
    attention: false,
    count: 0,
  });
});

test("the summary counts merging, waiting and fixing tasks", () => {
  const lanes = views([entry("A", { step: "checks" }), entry("B"), entry("C")]);
  expect(mergeQueueSummary(lanes, [merged(at(HOUR))], NOW)).toEqual({
    text: "1 merging, 2 waiting",
    attention: false,
    count: 3,
  });

  const fixing = views([entry("F", { step: "fixing", fix: "ci" })]);
  expect(mergeQueueSummary(fixing, [], NOW)).toEqual({
    text: "1 fixing",
    attention: true,
    count: 1,
  });
});

test("a paused lane leads the summary and marks it for attention", () => {
  const paused: MergeLaneRecord = {
    repository: "acme/widgets",
    base: "jk",
    ejectsInRow: 3,
    pausedAt: at(MIN),
  };
  const one = views(
    [entry("A"), entry("B"), entry("F", { step: "fixing", fix: "update" })],
    [paused],
  );
  expect(mergeQueueSummary(one, [], NOW)).toEqual({
    text: "Lane paused, 2 waiting, 1 fixing",
    attention: true,
    count: 3,
  });

  const two = views(
    [entry("A"), entry("T", {}, "acme/tools")],
    [paused, { ...paused, repository: "acme/tools" }],
  );
  expect(mergeQueueSummary(two, [], NOW).text).toBe("2 lanes paused, 2 waiting");
});

test("times read as short texts", () => {
  expect(agoText(at(30_000), NOW)).toBe("just now");
  expect(agoText(at(5 * MIN), NOW)).toBe("5 min ago");
  expect(agoText(at(60 * MIN), NOW)).toBe("1 h ago");
  expect(agoText(at(26 * HOUR), NOW)).toBe("1 d ago");

  expect(queuedForText(at(23_000), at(0))).toBe("23 s");
  expect(queuedForText(at(6 * MIN + 10_000), at(0))).toBe("6 min");
  expect(queuedForText(at(2 * HOUR + 5 * MIN), at(0))).toBe("2 h");
});

test("a queued thread's mark is its place, Head or Fixing", () => {
  const [lane] = views([
    entry("A", { step: "checks" }),
    entry("B"),
    entry("F", { step: "fixing", fix: "ci" }),
  ]);
  const of = (name: string) => lane!.entries.find((candidate) => candidate.sessionId === name)!;
  expect(mergeQueueMark(of("A"))).toEqual({ text: "Head", attention: false });
  expect(mergeQueueMark(of("B"))).toEqual({ text: "2", attention: false });
  expect(mergeQueueMark(of("F"))).toEqual({ text: "Fixing", attention: true });
});

test("a queue entry shows the task like its thread row: the title without tag and task id", () => {
  const titles: Record<string, string> = {
    A: "[Ready] TASK-437.4: Auto-archive finished sub threads",
    B: "Fix the header",
  };
  const [lane] = views([entry("A"), entry("B")], [], (record) => titles[record.id]!);
  expect(lane!.entries[0]).toMatchObject({
    title: "Auto-archive finished sub threads",
    backlogTask: "TASK-437.4",
  });
  expect(lane!.entries[1]).toMatchObject({ title: "Fix the header" });
  expect(lane!.entries[1]).not.toHaveProperty("backlogTask");
});
