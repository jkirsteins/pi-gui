## ADDED Requirements

### Requirement: The open thread's view carries its intent

The mirror SHALL keep the open thread's `intent` from its newest snapshot, replace it with the `intent` of each applied change that has one, and clear it when another thread opens. The view's `intent` SHALL then be an `IntentView` with `kind`, `note` and `blocks`: the text as finished markdown, rendered once per text. `note` SHALL be "Not confirmed yet." for `unconfirmed` and the empty line for `empty`. Intent diagrams SHALL load like transcript diagrams.

#### Scenario: The open thread shows its intent and follows changes

- **WHEN** the online core with thread T open gets a snapshot for T whose `intent` is `{ kind: unconfirmed, text: "Show the **goal**." }`; then a change whose `intent` is `{ kind: understanding, text: "## Goal\n\nShow it.\n\n```mermaid\nflowchart TD\n  A-->B\n```" }`; then a change without `intent`; then a change whose `intent` is `{ kind: empty }`; then the user opens thread U; then a snapshot for U without `intent` arrives
- **THEN** after the snapshot, the view's `intent` has kind unconfirmed, the note "Not confirmed yet." and one paragraph block whose text is "Show the goal." with "goal" bold
- **AND** after the first change it has kind understanding, no note, a heading block "Goal", a paragraph "Show it." and a diagram block whose key is `diagram::key("flowchart TD\n  A-->B")`
- **AND** after the change without `intent` it is unchanged
- **AND** after the `empty` change it has kind empty, the note "No intent yet. It shows the first message once there is one." and no blocks
- **AND** with U open, before and after U's snapshot, the view has no `intent`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent the_open_thread_shows_its_intent_and_follows_changes`

#### Scenario: An intent change for the old thread does not reach a newly opened one

- **WHEN** the online core with thread A open applies A's snapshot with `intent` `{ kind: message, text: "A goal" }`; then the user opens thread B; then, before B's snapshot, a change arrives on the current `base` whose `intent` is `{ kind: understanding, text: "A confirmed" }`; then B's snapshot arrives with `intent` `{ kind: message, text: "B goal" }`
- **THEN** after the change, with B open, the view has no `intent`
- **AND** after B's snapshot, the view's `intent` has kind message and one paragraph block "B goal"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent an_intent_change_for_the_old_thread_does_not_reach_a_new_one`

#### Scenario: A diagram in the intent draws like a transcript diagram

- **WHEN** thread T is open with no reply that holds a diagram, and a snapshot gives T the `intent` `{ kind: understanding, text: "```mermaid\nflowchart TD\n  A-->B\n```" }`; the shell sends `Appearance` light and `LoadImage` for the diagram's key
- **THEN** that key's image state is ready and the shell gets one image effect for it whose bytes start with the PNG signature
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent a_diagram_in_the_intent_draws_like_a_transcript_diagram`

### Requirement: The demo threads carry intents

The demo host SHALL send an `intent` for the subscribed thread in every snapshot. The pricing-page task ("Add a pricing page", its Designer and its Implementer) SHALL have the same `understanding` with a Mermaid diagram. The release-notes task lead ("Write the release notes") SHALL have `unconfirmed` with its first user entry's text. Every other demo thread SHALL have `message` with its first user entry's text, or `empty` when it has none.

#### Scenario: The demo sends each kind of intent

- **WHEN** the demo starts and the user opens, in turn, "Add a pricing page" from the "TASK-30.1" pill of "Run epic TASK-30", its Designer, "Write the release notes", and "Add an offline banner"
- **THEN** the lead and the Designer show the same intent of kind understanding with a diagram block
- **AND** "Write the release notes" shows kind unconfirmed with the note "Not confirmed yet." and the blocks of its first user entry's text
- **AND** "Add an offline banner" shows kind message with one paragraph block "Question 0" and no note
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo the_demo_sends_each_kind_of_intent`

### Requirement: The demo confirms an understanding live

The first message the user sends to "Write the release notes" SHALL make the demo confirm that task's understanding 15 demo ticks later. The demo SHALL then give that task's threads the `understanding` intent and send a change with it when one of them is open.

#### Scenario: The demo confirms the release notes understanding while the thread is open

- **WHEN** the demo starts, the user opens "Write the release notes" and sends "Confirm it", and fake time advances 14 demo ticks, then 1 more
- **THEN** after 14 ticks the view's `intent` still has kind unconfirmed with the note "Not confirmed yet."
- **AND** after the 15th tick it has kind understanding, no note, and a heading block "Release notes"
- **AND** opening "Check every link in the release notes draft", a helper of that task, then shows the same understanding
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo the_demo_confirms_the_release_notes_understanding_while_open`
