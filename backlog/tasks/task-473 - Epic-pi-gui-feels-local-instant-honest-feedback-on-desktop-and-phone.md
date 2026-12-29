---
id: TASK-473
title: 'Epic: pi-gui feels local - instant, honest feedback on desktop and phone'
status: To Do
assignee: []
created_date: '2026-12-24T10:06:41Z'
updated_date: '2026-12-29T12:32:27Z'
labels:
  - epic
  - ux
  - desktop
  - ios
  - remote
dependencies: []
priority: high
type: feature
ordinal: 637000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user reports the UI feels unsmooth. (1) A sent message sometimes stays in the input box for a while although it was sent. (2) A sent message disappears and only shows up in the transcript later, with no sign of what is happening. (3) On the phone a thread's transcript sometimes shows empty until the user scrolls. The user wants every interaction to feel local and reactive, even when the phone or an async process must confirm. Work goes one subtask at a time.

## UX principles every subtask must meet (the review bar)
- P1 Acknowledge every input within 100 ms. Busy state by 150 ms, progress text after about 1 s (Nielsen response time limits, RAIL).
- P2 Optimistic send. Your own message shows in the transcript at once as "sending". The confirmed copy replaces it in place, with no duplicate and no flicker (local-first: Linear sync engine, Figma, Ink & Switch).
- P3 Idempotent sends. Every message carries a client id from the first keypress to pi. Retries and reconnect replays are removed as duplicates. Acknowledgement goes by id, not by text.
- P4 Honest message states: sending -> accepted/queued -> delivered, or failed with Retry and Edit. Never a silent loss, never a false "sent".
- P5 Never lose or resurrect a draft. Drafts are per thread, kept locally, and restored on failure. A late echo never brings sent text back.
- P6 No blank screens. Show cached content or a loading state, never an empty pane. No layout jumps.
- P7 Local-first cache. Show the last known transcript at once, then reconcile in the background.
- P8 Offline and reconnect. Mark the view stale but keep it readable and typable. Queue or clearly refuse actions. Resync merges into what is shown and never wipes it.
- P9 Scroll anchoring. Follow the bottom only when the user is there. Your own send always brings you to it. A jump-to-latest button whenever you are not at the bottom.
- P10 Live activity. A visible activity mark while work runs, gone the moment the turn ends.
- P11 Every slice ships an automated check that fails without the fix, using the slow-main test hook, holdPhoneCommands/local relay helpers, Rust core tests, or the phone demo latency seam.

## Audit (2026-12-24, traced in code, not yet reproduced on a device)
Desktop:
- Sent text can come back into the composer: a draft save already applied by main is pushed after Enter cleared the box, and the renderer adopts it. Main later clears the draft without a new sync nonce, so the window never sees the empty draft (use-composer-draft-sync.ts, app-store.ts setComposerDraftForSession, app-store-composer.ts). A second Enter sends twice. Main stalls (TASK-281.41) widen the window.
- Enter is silently ignored while a send is pending (use-session-composer.tsx). Pending can last through a session open or a queue write plus a full refresh.
- No optimistic user row: main adds it only after ensureSessionReady, waitForStartingPrompt, reload settling and persistSnapshot (app-store-composer.ts, session-supervisor.ts). The specs even lock this in (composer-send, action-feedback).
- A send while scrolled up leaves your message out of view (use-timeline-viewport.ts).
- Thread switch: composer inert and transcript skeleton until main answers through the serialized window queue.
- Queued messages are acknowledged by exact text match (TASK-349). "Working..." waits for agent_settled (TASK-345). Replies still carry full app state and rows recompute on unrelated pushes (TASK-425).
Phone:
- No optimistic bubble. The desktop answers command_result ok before submit starts (phone-commands.ts). Later failures are only logged. Queued follow-ups are not projected to the phone.
- ComposerBar clears the text whatever the outcome, so a failed or unconfirmed send loses it.
- Opening a thread clears entries before Subscribe (mirror.rs) with no loading flag. Every snapshot (resync, reconnect) clears and keeps only the newest page. The LazyVStack bottom pin can land past real content, so it shows empty until a scroll (ThreadScreen.swift; likely, related to TASK-360.47).
- A dead socket looks Online for 10 to 15 s after foreground or a network change (connection.rs, 3 missed pings 5 s apart; sendBinary errors ignored).
- Composer disabled while stale. iPhone ThreadScreen has no .id(thread.id), so drafts and scroll state leak between threads.
- Every frame rebuilds and bincode-decodes the full view model on the main actor.
- The demo host answers synchronously, so no phone test can see a waiting state.

Related but not moved: TASK-281 (performance epic; measured lag), TASK-360 (iOS App Store epic). Child threads of the audit: desktop 5e4a087a, phone 291e36af, principles 4127bc1a.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every subtask is done or closed
- [ ] #2 With the slow-main hook delaying main by 2 s, a desktop send shows the user's message in the transcript within 150 ms and the composer never shows the sent text again
- [ ] #3 With phone replies delayed by 2 s, a phone send shows the user's message at once and a failed send keeps the text with Retry
- [ ] #4 Opening a thread on the phone never shows an empty transcript without a loading state
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-24: moved under this epic (commit a4529216): TASK-349, TASK-345, TASK-457, TASK-348, TASK-450, TASK-425, TASK-382, TASK-461, TASK-462, TASK-391, TASK-281.27 (from TASK-281), TASK-360.47 and TASK-360.36 (from TASK-360). How they map to the slices: TASK-349 is fixed at its root by TASK-473.12. TASK-457 and TASK-281.27 belong with TASK-473.8. TASK-348 goes with TASK-473.9. TASK-360.47 goes with TASK-473.11. TASK-382 goes with TASK-473.13. TASK-360.36 and TASK-462 go with TASK-473.5. TASK-345 (P10), TASK-450 and TASK-391 (P4), TASK-425 (render cost) and TASK-461 (P3) stand alone. TASK-281.41 (main stalls) stays under TASK-281 and is related. Suggested first slice: TASK-473.1, which has no dependencies.

2026-12-26 reshape (user decisions): desktop and phone share one client core and behave the same; no subtask merges with one surface done. Foundation TASK-473.17. Merged and archived as duplicates: TASK-473.4 -> 473.7; TASK-473.11, TASK-281.27, TASK-457 -> 473.8; TASK-348, TASK-360.47 -> 473.9. TASK-473.5 now retires demo mode entirely. Dropped from the epic: TASK-450, TASK-461, TASK-462. New from the follow-up audit: 473.16 archive, 473.18 model/thinking/settings, 473.19 thread list and project actions incl. fork, 473.20 app-wide action queue, 473.22 Stop, 473.23 queue/attachments/card answers. User request: 473.21 remove user-facing pi-gui references.

P12 (user rule, 2026-12-26): new client features go into the shared Rust core; never extend client logic or state specifically in TypeScript. The desktop window is a thin view over the core. Every subtask after TASK-473.17 follows this; TASK-473.17 records it in the specs with a check where possible. TASK-473.17 scope also includes the thread list and thread actions.

2026-12-29 user rule: "don't do any work that is useful for Linux or windows since we will remove those." No subtask builds, fixes or tests anything only for Linux or Windows. Dropping them is TASK-544.
<!-- SECTION:NOTES:END -->
