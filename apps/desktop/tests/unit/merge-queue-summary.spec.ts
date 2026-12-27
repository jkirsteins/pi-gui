import { expect, test } from "@playwright/test";
import {
  mergeQueueViews,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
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
