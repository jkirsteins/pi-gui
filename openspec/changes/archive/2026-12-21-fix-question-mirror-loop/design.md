## Context

`AppStore.handleSessionEvent` (`apps/desktop/electron/application/app-store.ts`) calls `workflowOwner.mirrorLeadOutcome(requestId, outcome)` for every `transcriptItemAppended` event of a question with an outcome, from any session. `mirrorLeadOutcome` (`apps/desktop/electron/workflows/app-store-workflows.ts`) looks the request id up in `mirrored` (request id -> workflow thread) and calls `host.appendQuestionRecord(thread, { requestId, outcome })`. `SessionSupervisor.appendQuestionRecord` (`packages/pi-sdk-driver/src/session-supervisor.ts`) calls `recordQuestion` on the workflow thread. That emits `transcriptItemAppended` in the workflow thread with the same request id and outcome. `handleSessionEvent` then calls `mirrorLeadOutcome` again. Nothing stops the loop.

## Goals / Non-Goals

Goals: each mirrored lead question gets one outcome record in its workflow thread. The echo does not loop. Non-workflow recording is unchanged.

Non-goals: trimming the user's 443 MB session file, removing duplicates already written, the phone thread-list budget.

## Decisions

### 1. Mirror only outcomes from the asking lead, and only once

`mirrored` becomes `Map<string, { thread: SessionRef; lead: SessionRef; outcome: boolean }>`. `mirrorLeadQuestions` sets `{ thread, lead, outcome: false }` where it sets the thread today (the `lead` is the node's `leadRef`, already in scope).

`mirrorLeadOutcome` gets a first parameter:

```ts
function mirrorLeadOutcome(
  source: SessionRef,
  requestId: string,
  outcome: QuestionRecordOutcome,
): Promise<void>
```

It returns `Promise.resolve()` without writing when there is no entry, when `entry.outcome` is true, or when `source` is not `entry.lead` (compare `workspaceId` and `sessionId`). Otherwise it sets `entry.outcome = true` and returns `mirror(entry.thread, { requestId, outcome })`.

`handleSessionEvent` passes `event.sessionRef` as `source`.

Why both guards:
- The source check fixes the cause. The echo comes from the workflow thread, not from the lead, so it is never mirrored. It also stops an unrelated thread that happens to reuse a request id.
- The once flag makes the rule "exactly once" hold even if the lead reports the same outcome again, for example when its transcript item is appended twice.

Why the entry is kept, not deleted: the existing test "a lead question still pending after its outcome is not recorded again" needs `mirrored` to keep the request id. A lead's dialog can still be listed in `pendingDialogs` after its outcome. Deleting the entry would let `mirrorLeadQuestions` record the question again.

No error path resets the flag. There is no retry of outcome writes today, and a failed write is logged as now.

Rejected: dedupe in `SessionSupervisor.appendQuestionRecord` by looking for an existing outcome entry. It hides the loop in a lower layer, scans entries on every write, and still leaves a wasted event round trip.

### 2. Tests at the owner level

The scenario uses `createWorkflowOwner` with a fake host, as the existing tests in `apps/desktop/tests/unit/workflow-questions.spec.ts` do. The fake `appendQuestionRecord` records each write and, for an outcome write, calls `owner.mirrorLeadOutcome(to, requestId, outcome)` without awaiting, as the real supervisor's event does. The echo is capped (stop echoing after 30 writes) so a failing run ends. The test awaits a short delay (for example 100 ms) before it checks the writes.

The app-store line is covered by the type checker: the new first parameter makes the old call fail to compile.

## Spikes

Spike in `/tmp/spike-mirror-loop`, a `git archive` copy of this worktree's HEAD with the primary checkout's `node_modules` linked in.

1. Loop reproduced on current code. A test with two mirrored confirm cards "a" and "b", an echoing fake host and the old signature produced 31 writes: `a asked, b asked, a closed, a closed, b closed, a closed, b closed, ...`. The two ids alternate, which matches the user's session file.
2. Fix checked. With Decision 1 applied and the test calling `mirrorLeadOutcome(ref("L1"), ...)`, the same test produced exactly 4 writes: `a asked, b asked, a closed, b closed`. The existing three tests in `workflow-questions.spec.ts` passed (with the existing outcome test changed to pass `ref("L1")`). `tsc --noEmit` in `apps/desktop` reported no errors after the app-store call passed `event.sessionRef`.
3. The test "two answered lead questions are each recorded once", written as in the spec, passes with Decision 1 and exits 1 on current code. Mutations: with only the once flag, or only the source check, it exits 1, so each guard is checked. A separate one-question echo test caught nothing that this test misses, so it was merged into it. The existing test "a lead question still pending after its outcome is not recorded again" passed in all three variants.
4. Why the test fails on current code: with the old `mirrorLeadOutcome(requestId, outcome)` the new call passes a `SessionRef` as the request id, so nothing is mirrored and the expected "closed" writes are missing. Without that argument mismatch, spike 1 shows it fails on the loop itself.

## Review bar

The checks prove, at the workflow owner level with a fake host:
- one outcome write per mirrored question when the write echoes back from the workflow thread;
- two questions do not ping-pong;
- a repeated outcome from the lead is not written again;
- an outcome from a thread other than the asking lead is not written.

They do not prove:
- that `SessionSupervisor` really emits the echo event (read from the code, not tested);
- the `handleSessionEvent` wiring beyond the type check;
- the state publish rate to windows and the phone (it follows from the stopped writes, not measured);
- the real Electron surface. The existing e2e scenario "a lead's cards are answered in the workflow thread" already checks exactly two outcome records in the workflow thread on the real app, but it runs only once at the end and may miss later copies.

These are accepted risks.

## Risks / Trade-offs

- `mirrored` keeps one small entry per question for the app's lifetime, as today.
