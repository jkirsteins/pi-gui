---
id: TASK-360.26
title: Phone core and iOS app show and answer pi-gui cards
status: Done
assignee: []
created_date: '2026-12-16T13:34:40Z'
updated_date: '2026-12-16T21:18:32Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.9
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 529000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-360.9 ("Answer every pi-gui card from the phone") grew to about 4000 lines. The user split it on 2026-12-16:
- TASK-360.9 keeps the desktop and protocol half. That covers sending the open card and its question records to the phone, loading section text in pages, validated phone answers through the window's own code path, the 64 KB limit, the first-answer-wins race fix, generated protocol types, and an end-to-end run with a Rust test phone.
- This task is the phone half: the scenarios 8 to 12 of the TASK-360.9 design (OpenSpec change `phone-cards`). Start from that design and its spikes.

Scope:
- The Rust phone core (`crates/pi-remote-core`) mirrors the card and question records and loads section text page by page. It answers with an option, text, or both, or dismisses.
- The demo host gets an approval card.
- The iOS app shows cards following the inline question model of TASK-417. A question's content shows in the transcript, open while it waits and folded to the answer after. In workflow threads it carries the label of the subtask that asks. The phone card holds only the answer controls.
- The needs-you mark follows the card.
- When the desktop or the phone answered first, the app shows "Answered on the desktop: X".

Left out (as in TASK-360.9): text and editor prompts, outline folding and word-level change rows (markdown only), attachments, and a "Sent from phone" mark.

The iOS code follows the guardrails of TASK-360.20 (Swift 6 strict concurrency, warnings as errors, SwiftLint, swift-format).

Needs: TASK-360.9 (desktop side and protocol types), which itself merges after TASK-417. TASK-360.10 (TestFlight) waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.9, TASK-360.10, TASK-360.19, TASK-417
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone core mirrors open cards and question records and loads each section's text in pages, covered by cargo tests with a card larger than 64 KB
- [ ] #2 From the iOS app the user can answer a card with an option, with text, with both, or dismiss it, and the desktop receives exactly that answer
- [ ] #3 A question's content shows in the phone transcript where it was asked, open while waiting and folded to its answer after; in workflow threads it carries the asking subtask's label; the phone card holds only the answer controls
- [ ] #4 When the other side answered first, the app shows who answered and what, and changes nothing
- [ ] #5 iOS UI tests against the demo host and one end-to-end test against a real desktop through a local relay cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Notes from the TASK-360.9 design (change phone-cards, desktop and protocol half)

What TASK-360.9 delivers that this task builds on:
- Protocol (pi-remote-protocol envelope.rs, no version bump): `Card { id, thread, subtask?, heading, options, close: dismiss|cancel }`; `cards: Vec<Card>` on StateSnapshot and `cards: Option<Vec<Card>>` on StateChange (absent = unchanged, empty = closed); `EntryKind::Question` with `TranscriptEntry.question: Option<QuestionEntry { id, subtask?, outcome? (none while open), sections: Vec<String> labels, "" = unnamed } >` (entry text = heading); `Message::SectionRequest { thread, question, section, offset }` and `Message::SectionPage(SectionPage { thread, question, section, offset, total, text })` (byte offsets, whole characters, longest run that fits 65519 bytes); `ThreadAction::Answer { card, option?: u32, text? }` and `ThreadAction::Dismiss { card }`. Answers go to `card.thread` (the owner, a lead thread in a workflow).
- A losing answer gets command_result ok false with: "Answered on the desktop: <option>", "Answered on the phone: <option>", "Closed on the desktop without an answer.", "Closed on the phone without an answer.", or "This card is already closed." The projected record outcome is the winner's.
- Stopgap in pi-remote-core to replace: entries_view/items skip question entries; act treats Answer/Dismiss as not allowed; the demo refuses answer/dismiss with "Not supported in the demo.".

Design drafted for this half:
- Core: Mirror keeps `cards` (snapshot sets; change with cards replaces; without keeps) and `sections: HashMap<(question id, section), { text, total, in_flight }>`, cleared by open_thread. It loads section 0 of each open record by itself; `LoadSection { question, section }` loads others; one request in flight per section; it ignores pages it did not ask for (thread not open, offset != bytes held).
- View: `ThreadView.card: Option<CardView { id, subtask, heading, options, ticked, close_label, pending }>`, `ThreadView.card_notice`, `ItemView::Question { index, id, heading, subtask, outcome, sections: Vec<SectionView { index, label, loading, blocks? }> }` (blocks = markdown::render once the whole text is held, cached like replies).
- Events: TickOption { index } (toggle one), DismissCard, LoadSection. With a card shown and not stale: Send allowed (it sends Answer with the ticked option and the non-blank text, nothing when both are missing), Stop while running, no Steer or Queue. Pending card: ticks, Send and Dismiss send nothing. A refused answer sets card_notice (kept when the card goes; cleared by a new card id, OpenThread or CloseThread). Stale: card events send nothing; a waiting card command ends with "Not confirmed: the connection was lost."
- Demo: demo-2 "Approve the dark mode design" gets entry 6, an open question `demo-card` with the sections "Proposal" (starts "Switch the app to a dark theme when the system is dark.") and "Design" (about 3000 bytes, ending "End of the design."), served in pages of at most 1024 bytes, and the card (options ["Confirm"], close cancel). answer: outcome "Confirm" (option 0) or "Not answered" (text alone), card gone, needs-you cleared, text becomes a user entry plus a streamed reply. dismiss: outcome "Cancel". The existing composer demo test that sends "Hi" to demo-2 then answers the card with text alone.
- iOS: QuestionView (subtask, heading, "Waiting for your answer" `question-waiting-<i>` or outcome `question-outcome-<i>`; open records show sections, answered ones after a tap; a section row shows label or "Details", a spinner, then blocks via the existing reply views; a tap sends LoadSection). CardBar above ComposerBar (subtask, `card-heading`, `card-option-<i>` rows with a checkmark, `card-close` "Dismiss"/"Cancel", `card-notice`; disabled while pending). ComposerBar keeps Send; the core decides that it answers.

Scenarios drafted for this half (rewrite against the merged code):
1. Core: "card_and_question_records_follow_the_desktop_and_sections_load_page_by_page" (node scripts/check-cargo-test.mjs pi-remote-core cards ...): snapshot with card K (thread L, subtask "TASK-9 Lead", heading "Which database?", options Postgres/SQLite, Dismiss) and entries 10 user, 11 open question q1 (Proposal, Design), 12 question q0 outcome "Red"; exactly one section_request (q1, 0, 0); a page of the first 10 bytes of "# Proposal\n\nAll of it." with total 22 -> request at offset 10; repeated/other-thread/other-question pages change nothing; full text -> heading + paragraph blocks; LoadSection twice sends one request; a change without cards keeps the card; cards [] plus outcome "SQLite" removes it and keeps the loaded section; reopening forgets sections and asks again for q1 section 0 only.
2. Core: "the_card_answers_with_an_option_text_or_both_and_dismisses": tick toggles; Send "keep it small" sends answer for thread L with option 1 and the text; pending blocks; a new card K2 is not pending and has no tick; a blank send sends nothing; text alone sends answer with no option; DismissCard sends dismiss; a refused dismiss "Answered on the desktop: SQLite" stays as the notice after the card goes and clears on card K3; running with a card: Send and Stop, no Steer or Queue; desktop offline mid-answer -> "Not confirmed: the connection was lost." and nothing sends while stale.
3. Core demo (modified demo_host_simulates_a_desktop_inside_the_core): the card and record on demo-2; Design loads in 2+ pages ending "End of the design."; Confirm + "Ship it" -> outcome Confirm, user entry, streamed reply, no needs-you; text alone "Approved" -> "Not answered"; DismissCard -> "Cancel"; still no socket/storage/random effects.
4. iOS demo: PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered (node apps/ios/scripts/ios.mjs test --only ...): the row shows "Needs you"; the card shows heading, "Confirm", "Cancel"; the record shows "Waiting for your answer" and the Proposal text; Send shown, no Steer or Queue; tapping "Design" shows "End of the design."; Confirm + "Ship it" -> card gone, outcome Confirm, message, no "Needs you" in the list; relaunch: "Not yet" alone -> "Not answered"; relaunch: Cancel -> "Cancel".
5. iOS e2e against a real desktop (PiUITests/DesktopE2ETests/testAnswersCards driven by a new Playwright test in apps/desktop/tests/production/ios-app.spec.ts, e.g. "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark"): a project extension tool asks the choice named in its args with context "We need one store." and logs answers; the scripted model calls it ("Which database?", Postgres/SQLite) on "start", and ("Which cache?", Redis/None) on "again". The app shows Needs you and the card; it ticks SQLite + "keep it small" -> log "SQLite" and the user message reaches the model. Race: the test holds phone commands, the window sends "again", the app ticks Redis and taps Send, once the desktop holds 1 command the window ticks None and Sends, the test releases -> the app shows "Answered on the desktop: None", its record shows "None", the log holds exactly SQLite and None, and the needs-you mark goes.
   This needs a new main test hook in app test mode only: `__PI_APP_TEST_HOOKS.holdPhoneCommands()`, `heldPhoneCommands(): number`, `releasePhoneCommands()`. While held, the phone `received` callback in main.ts queues `command` messages; release passes them on in order; other messages pass at once. Add helpers in apps/desktop/tests/helpers/remote-bridge.ts.

Spikes and facts (from TASK-360.9):
- Fixture: designTabs on openspec/changes/archive/2026-12-09-pi-runtime-process = Proposal 10254 B, "Specs (74 scenarios)" 54830 B, Design 84005 B (149 KB). A single tab needs paging. A desktop Playwright unit test can import plugins/lifecycle/src/ask to build it. A Rust test can instead use a fixed string over 64 KB.
- The race is real without the claim. TASK-360.9 fixes it on the desktop.
- The iOS app does not use the protocol's generated Swift; it uses the core's facet-generated view types.

Open risks:
- If the winning answer later fails (its text write is refused), the card reopens. A phone that lost was already told "Answered on ..."; it sees the card again on the next push.
- A select whose card JSON passes 16 KB keeps only its first options. The phone can still reply with text.
- Until TASK-417's mirror lands, a workflow thread sends the lead's card but no record.
- Long sections on a phone screen: the look and scrolling are not checked by tests.

OpenSpec change: phone-core-ios-cards (Spec task).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #172: https://github.com/jkirsteins/pi-gui/pull/172
<!-- SECTION:FINAL_SUMMARY:END -->
