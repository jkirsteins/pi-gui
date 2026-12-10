## Context

Findings from reading the code:

- `WindowOwner` has one `SerializedActionQueue` for all windows. The `submitComposer` IPC handler runs a submit in that queue when `composerSubmitNeedsSenderView` is true. That is the case for any "/..." text while the thread's commands are unknown, so it is the case while pi starts.
- In the queue, `submitComposerToSession` awaits `store.ensureSessionReady(...)`, which waits for pi. Every later window action waits behind it.
- `RuntimeRouter` in `runtime-families.ts` keeps each family's state: `stopped | starting | ready | busy | crashed | crashLoop`. A thread with no family yet has no entry. `statusOf` maps these states to the UI status, and it returns `undefined` for both "ready" and "stopped", so the renderer cannot tell them apart. Main can.
- `submitComposer` already refuses a send for a thread blocked by MCP. It keeps the text in `composerDraftsBySession` and returns `store.withSessionError(...)` without waiting. The renderer then puts the returned draft back into the empty composer. The new guard copies this pattern.
- The composer only sends for the selected thread, and selecting a thread already starts its pi: `selectSession` -> `selectSessionFast` -> `hydrateSelectedSessionAfterSelection` -> `ensureSessionReady` -> `driver.openSession`, and `RuntimeRouter.ensureProcess` starts a `stopped` or `crashed` family. So a never-started family cannot be the composer's thread.
- After a crash, `onProcessLost` in `app-store.ts` drops the thread's subscription, and the family stays `crashed` until its next use (the existing requirement "A crashed family stops until its next use" in `runtime-recovery`). A message sent in the thread, or selecting the thread again, starts the new process. So a refused command never waits forever, and the refusal needs to start nothing.
- Selecting a thread of a starting family runs `ensureSessionReady` inside the queue while its history loads. That holds the queue too. TASK-281.8 tracks it, and it is out of scope here. The test opens Settings without selecting another thread.

## Goals / Non-Goals

**Goals:**

- A slash command sent while pi is not ready never holds the window queue.
- The text is not lost, and the user sees why it did not run.

**Non-Goals:**

- Running the command by itself once pi is ready. The user sends it again.
- The selection hold (TASK-281.8).
- Timeouts when pi never starts.

## Decisions

1. **Refuse in `submitComposer`, right after the MCP-block check.** The condition is: the trimmed text starts with "/" and `store.runtimeAcceptsCommands(sessionRef)` is false. The submit then returns at once, so even when it ran in the queue, the queue entry ends at once.
2. **"Accepts commands" means the family state is `ready` or `busy`.** `busy` keeps today's behaviour for a thread whose extension blocks its process. Every other state, and a thread with no family, is refused.
3. **The refusal starts nothing.** Selecting the thread already started its pi. After a crash, the next use restarts it, as for any other work (see Context).
4. **The message is a thread error:** "pi is not ready yet. Send the command again once it is." It uses the existing composer error banner.
5. **The rest stays as on `jk`.** The `ensureSessionReady` call in `submitComposerToSession` stays. With pi ready, it no longer waits.

Dropped design: waiting for pi outside the window queue, then running the command. It met the goal, but review round 1 found 3 in-flight races (crash restart, draft loss and the wrong thread getting the text), and each needed a guard. Refusing has no in-flight submit, so none of them can occur.

## Risks / Trade-offs

- [The user must resend the command] -> The user accepted this. The text stays in the composer, so one Enter resends it.
- [The refusal message stays after pi is ready] -> The next successful submit clears it, as with the MCP block.
