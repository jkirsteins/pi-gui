import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { BacklogTaskSummary } from "../../contracts/backlog";
import {
  NO_FILTERS,
  activeFilters,
  applyFilters,
  filterChoices,
  filterOptions,
  filterTasks,
  groupTasks,
  hideDone,
  isBlocked,
  type BacklogGrouping,
  type BacklogSort,
} from "../../contracts/backlog-view-model";
import { phoneBacklogTasks } from "../../electron/remote/phone-backlog";

const FIXTURE = path.resolve(
  __dirname,
  "../../../../crates/pi-remote-core/tests/fixtures/backlog-view.json",
);

interface FixtureCase {
  readonly name: string;
  readonly query: string;
  readonly sort: BacklogSort;
  readonly grouping: BacklogGrouping;
  readonly show_done: boolean;
  readonly filters: readonly string[];
}

interface Fixture {
  statuses: string[];
  summaries: BacklogTaskSummary[];
  cases: FixtureCase[];
  generated?: unknown;
}

function generate(fixture: Fixture) {
  const { statuses, summaries } = fixture;
  const options = filterOptions(summaries);
  return {
    tasks: phoneBacklogTasks(summaries),
    results: fixture.cases.map((entry) => {
      let saved = NO_FILTERS;
      for (const key of entry.filters) {
        const choice = filterChoices(activeFilters(saved, options), options).find(
          (candidate) => candidate.key === key,
        );
        if (choice) saved = choice.toggle(activeFilters(saved, options));
      }
      const active = activeFilters(saved, options);
      const searched = hideDone(
        applyFilters(filterTasks(summaries, entry.query), active, summaries, statuses),
        statuses,
        entry.show_done,
      );
      const groups = groupTasks(searched, entry.grouping, statuses, entry.sort, summaries);
      return {
        groups: groups.map((group) => ({
          key: group.key,
          label: group.label,
          ids: group.tasks.map((task) => task.id),
        })),
        choices: filterChoices(active, options).map(({ key, group, label, active: on }) => ({
          key,
          group,
          label,
          active: on,
        })),
        blocked: summaries
          .filter((task) => isBlocked(task, summaries, statuses))
          .map((task) => task.id),
      };
    }),
  };
}

test("the phone backlog fixture matches the desktop backlog view model", () => {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as Fixture;
  const generated = generate(fixture);
  if (process.env.PI_UPDATE_BACKLOG_FIXTURE === "1") {
    fs.writeFileSync(FIXTURE, JSON.stringify({ ...fixture, generated }, null, 2) + "\n");
    return;
  }
  expect(generated).toEqual(fixture.generated);
});
