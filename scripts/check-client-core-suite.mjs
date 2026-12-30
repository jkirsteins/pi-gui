// Proves the shared client-core suite runs, with the same names, on the phone core and on the window core.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

const required = [
  "suite_a_row_shows_the_first_mark_that_applies",
  "suite_a_task_member_has_no_row_of_its_own",
  "suite_waiting_and_running_rows_count_as_active",
  "suite_newest_pick_shows_until_its_answer",
  "suite_held_send_stays_pending_until_released",
  "suite_delayed_send_ends_pending_after_the_delay",
  "suite_failed_send_ends_pending_with_the_surface_outcome",
  "suite_transcript_update_replaces_rows_from_the_changed_row",
  "suite_transcript_rows_for_another_thread_are_dropped",
  "suite_transcript_update_that_does_not_fit_asks_for_a_full_copy",
  "suite_held_full_copy_keeps_the_shown_rows_until_it_arrives",
  "suite_held_open_shows_the_cached_rows_and_draft",
  "suite_a_reopened_thread_keeps_its_place_before_the_host_answers",
  "suite_cold_open_shows_loading_and_keeps_typed_text",
  "suite_the_cache_keeps_the_ten_threads_viewed_before_the_open_one",
  "suite_jump_button_shows_away_from_the_bottom_and_says_when_new_content_arrived",
  "suite_own_send_brings_the_view_to_the_bottom_and_follows_again",
  "suite_an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses",
  "suite_a_thread_that_is_not_done_asks_before_it_archives",
  "suite_an_empty_or_unchanged_project_name_sends_nothing",
  "suite_stop_needs_a_running_thread_that_no_other_thread_leads",
  "suite_a_stop_shows_until_its_run_ends",
];
const surfaces = ["pi-remote-core", "pi-client-wasm"];
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function cargoTest(surface, extra) {
  return spawnSync(
    "cargo",
    ["test", "--locked", "-p", surface, "--test", "client_core", ...extra],
    {
      cwd: process.cwd(),
      env,
      encoding: "utf8",
    },
  );
}

const errors = [];
const lists = surfaces.map((surface) => {
  const result = cargoTest(surface, ["--", "--list", "--format", "terse"]);
  if (result.status !== 0) {
    errors.push(`${surface}: listing the suite failed:\n${result.stdout}${result.stderr}`);
    return [];
  }
  return result.stdout
    .split("\n")
    .filter((line) => line.startsWith("suite_") && line.endsWith(": test"))
    .map((line) => line.slice(0, -": test".length))
    .sort();
});
if (!errors.length) {
  if (lists[0].join("\n") !== lists[1].join("\n")) {
    errors.push(
      `The surfaces list different suite tests:\n${surfaces[0]}: ${lists[0].join(", ")}\n${surfaces[1]}: ${lists[1].join(", ")}`,
    );
  }
  lists.forEach((names, at) => {
    for (const name of required) {
      if (!names.includes(name)) errors.push(`${surfaces[at]} lacks the suite test ${name}.`);
    }
  });
}
if (!errors.length) {
  for (const surface of surfaces) {
    const result = cargoTest(surface, []);
    if (result.status !== 0)
      errors.push(`${surface}: the suite failed:\n${result.stdout}${result.stderr}`);
  }
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`The suite of ${required.length} tests passes on ${surfaces.join(" and ")}.`);
}
