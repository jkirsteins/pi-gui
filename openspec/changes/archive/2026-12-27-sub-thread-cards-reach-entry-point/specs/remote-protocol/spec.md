## ADDED Requirements

### Requirement: The envelope carries the Sub-thread cards type and the raising thread's label at version 15

`SUPPORTED_VERSIONS` SHALL be 1 to 15, and `SUBTHREAD_CARDS_SINCE_VERSION` SHALL be 15. `DecisionType` SHALL have the variant `subthread_card`, which needs version 15. `Card` and `QuestionEntry` SHALL have an optional `from`: the label of the worker or helper thread that raised the card. A peer that does not know `from` ignores it.

#### Scenario: The Sub-thread cards type and the raising thread's label have the documented JSON

- **WHEN** the test serializes the decision type `subthread_card`, a decision row for it labelled "Sub-thread cards" with the value `ask`, a `Card` with id "q1", thread "w:r", from "Reviewer", heading "Allow a forced git command?", the options "Allow once" and "Refuse" and close `dismiss`, a `QuestionEntry` with id "q1", from "Reviewer" and the outcome "Allow once", and the same card and entry without `from`
- **THEN** they are `"subthread_card"`, `{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}`, `{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}` and `{"id":"q1","from":"Reviewer","outcome":"Allow once"}`, and the two without `from` have no `from` key
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` is 1 to 15 and `SUBTHREAD_CARDS_SINCE_VERSION` is 15
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol subthread_cards subthread_cards_and_the_raising_thread_label_have_the_documented_json`

## MODIFIED Requirements

### Requirement: The envelope carries the merge queue and its actions

`StateSnapshot` SHALL have an optional `merge_queue` list and `StateChange` an optional `merge_queue` list of `MergeLane` items (`id`, `label`, `activity`, optional `paused_text`, `entries`). A `MergeEntry` SHALL have `thread`, `title`, optional `position`, `head`, `step_text` and `step_since`. `ThreadSummary` SHALL have an optional `merge_status`. `ThreadAction` SHALL have `leave_merge_queue` and `Message` `resume_merge_lane { id, lane }`. They need protocol version 14.

#### Scenario: The merge queue and its actions have the documented JSON

- **WHEN** the test serializes `leave_merge_queue` as a command with id "c1" and thread "w1:a", `resume_merge_lane` with id "c2" and lane "acme/old:jk", a snapshot with seq 1 whose `merge_queue` holds one lane `{ id: "acme/widgets:jk", label: "acme/widgets into jk", activity: active, entries: [{ thread: "w1:a", title: "A", position: 1, head: true, step_text: "Updating the branch", step_since: "2026-12-26T10:00:00.000Z" }, { thread: "w1:e", title: "E", position: none, head: false, step_text: "Fixing CI", step_since: "2026-12-26T09:00:00.000Z" }] }`, a thread summary with `merge_status` "Approved for merge - updating with base", and a change with seq 2, base 1 and an empty `merge_queue`, and parses each JSON back
- **THEN** the action is `{"type":"leave_merge_queue"}`, and the resume message is `{"type":"resume_merge_lane","content":{"id":"c2","lane":"acme/old:jk"}}`
- **AND** the snapshot's `merge_queue` is `[{"id":"acme/widgets:jk","label":"acme/widgets into jk","activity":"active","entries":[{"thread":"w1:a","title":"A","position":1,"head":true,"step_text":"Updating the branch","step_since":"2026-12-26T10:00:00.000Z"},{"thread":"w1:e","title":"E","head":false,"step_text":"Fixing CI","step_since":"2026-12-26T09:00:00.000Z"}]}]`, and the change has `"merge_queue":[]`
- **AND** the summary has `"merge_status":"Approved for merge - updating with base"`, and a summary without one has no `merge_status` key
- **AND** a paused lane serializes `"activity":"paused"` and its `paused_text`, a lane with no `paused_text` has no `paused_text` key, and a snapshot with no lanes has no `merge_queue` key
- **AND** each JSON parses back to an equal value, and `MERGE_QUEUE_SINCE_VERSION` is 14
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol merge_queue merge_queue_and_its_actions_have_the_documented_json`
