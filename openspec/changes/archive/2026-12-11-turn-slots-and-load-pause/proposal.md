# Proposal

Backlog task: TASK-187 (epic TASK-281, pi-gui stays responsive).

## Why

Many agent threads run at once: leads, designers, implementers, reviewers, babysitters, epic workflows and scheduled tasks, across several projects. Together they overload the machine. A load average of about 550 was seen on a 10-core Mac. Tests then time out, commit hooks fail, and agents spend turns diagnosing load and sleeping. Total throughput drops when everything runs at once.

Most of the load comes from the tools that turns run (tests, builds, simulators), not from pi itself. So pi-gui should limit how many agent turns run at once, and it can hold back lower-priority threads while the machine is busy. A held thread must always show why it waits. It must never look idle or frozen.

## What Changes

The change adds one layer, a **turn gate**, in front of every agent-started turn. The threads themselves do not change: their status, their message queue and the way their messages are delivered stay as they are. The gate only allows or holds the next turn start. Holding a start never changes the thread. Resuming only opens the gate. The wait state that the user sees comes from the gate.

- **Turn slots.** The gate limits how many agent turns run at once, across all threads and all projects. The limit is on by default, at 5.
  - A turn holds a slot while it runs. A thread that is idle holds none. A thread whose turn has an open question or prompt for the user holds none either, so a lead blocked in `ask_user` cannot block the thread that must answer it.
  - A turn that an agent, an epic workflow, a scheduled task or a child completion notice starts waits at the gate when all slots are in use. The thread shows "Waiting for a free slot" in its sidebar row and its thread header. The start goes through on its own when a slot frees. Messages keep their order, and none is lost or sent twice.
  - A message to a thread that is already running is no turn start, so it never waits at the gate.
  - A message the user sends from the composer, or queued while the thread ran, always starts at once. Its turn still counts toward the limit.
  - The agent tools that start a turn in another thread (`create_child_thread`, `send_message_to_thread`) never wait inside the calling turn for the gate. They return at once and say that the thread is waiting. So no turn can hold a slot while it waits for a turn that waits for a slot.
- **Load pause.** The gate can hold low-priority starts while the machine is busy. It is off by default.
  - The load signal is the 1-minute load average divided by the number of CPU cores. It includes load from outside pi-gui.
  - At or above "Pause above" (default 2.0 per core), the gate holds starts of scheduled-task runs, reviewers and PR babysitters. Leads, implementers and other threads are never held by the load; the turn limit is their brake. A held thread shows "Paused - high load".
  - The held starts go through once the load stays below "Resume below" (default 1.5 per core) for "Resume after" (default 60 seconds).
  - A running turn is never interrupted, and no process is suspended.
  - A start requested while its thread is open in a visible window is never held by the load. A thread that was already held when the user opens it stays held.
- **Resume anyway.** The thread header of a waiting or paused thread has a "Resume anyway" button. It opens the gate for that thread at once. The turn counts toward the limit.
- **Settings.** A new Settings page "Agent turns" has: the limit on or off and its value, the load pause on or off, "Pause above", "Resume below" and "Resume after". The values survive a restart.
- **A text prompt keeps what the user typed.** Today the text typed into an open text prompt is wiped whenever a state update hands the window a new copy of the same prompt, for example a status update of the prompt's thread or the reply to answering another card. Under load this makes the epic-workflow check "a lead's cards are answered in the workflow thread" fail with an empty answer. The prompt now keeps its text until it is submitted or cancelled, and each new prompt starts from its own initial value.
- **Test control.** In test mode, tests feed load readings with their own timestamps through the existing main-process test hooks, so no check depends on the real machine load or the wall clock.

Out of scope: memory pressure as a signal, suspending running processes, changes to the runtime process model, and pausing in the middle of a turn. A turn that a pi extension starts by itself (for example the lifecycle plugin's `merge-approved` message) starts at once and counts toward the limit: pi starts such turns internally, and pi-gui cannot hold them without forking pi.

## Capabilities

### New Capabilities

- `turn-slots`: the turn gate and its limit on agent turns running at once, which starts wait and which do not, the "Waiting for a free slot" state, "Resume anyway", the Settings page, and that agent tools never wait in a turn for the gate.
- `load-pause`: the load signal and its resume rule, which starts the load holds, the "Paused - high load" state, and the test control for load readings.

### Modified Capabilities

- `user-questions`: a text prompt keeps what the user typed across state updates.
- `scheduled-tasks`: a scheduled run whose start is withdrawn before its turn begins records nothing.

## Impact

- Main: new `apps/desktop/electron/turn-gate/` (the gate and the load monitor), `apps/desktop/electron/application/app-store.ts` (wiring, the `turnWait` projection, settings), `apps/desktop/electron/conversation/app-store-composer.ts` (agent starts to an idle thread pass the gate first), `apps/desktop/electron/orchestration/app-store-orchestration.ts` and `orchestration-runtime.ts` (the `waiting` delivery status; a start waiting at the gate counts as pending work), the scheduled-task binding in `app-store.ts`, `apps/desktop/electron/runtime/main-host-handlers.ts` and `runtime-entry.ts` (the driver's gate request), `apps/desktop/electron/persistence/app-store-persistence.ts`, `apps/desktop/electron/ipc/`, `apps/desktop/electron/windows/window-owner.ts` and `apps/desktop/electron/main.ts` (viewed threads, load readings, test hook).
- Driver: `packages/pi-sdk-driver/src/session-supervisor.ts` asks the gate before a queued message starts a turn.
- Contracts and renderer: `apps/desktop/contracts/desktop-state.ts` and `ipc.ts`, the preload, the sidebar row mark, the thread header, a new Settings page and its strings.
- Renderer text prompt: `apps/desktop/src/features/extensions/question-card.tsx` and `extension-session-ui.tsx`, with a new test in `apps/desktop/tests/core/question-cards.spec.ts`.
- Tests: new `apps/desktop/tests/unit/turn-gate.spec.ts`, `apps/desktop/tests/core/turn-gate.spec.ts`, `packages/pi-sdk-driver/test/queued-start-gate.test.mts`. The parallel-children benchmark turns the limit off.
