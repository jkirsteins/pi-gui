## MODIFIED Requirements

### Requirement: The workflow thread is told when no subtask is left to run

pi-gui SHALL send the workflow thread one message when no subtask of its workflow is running or waiting: each one is merged, skipped, or ended without a merge. The message SHALL give the counts of merged and skipped subtasks, SHALL say that this says nothing about the epic's goal, and SHALL tell the thread to check the epic's backlog task. When subtasks ended without a merge, the message SHALL also give their count and their task ids, and SHALL tell the thread to find out whether their work is still wanted, to ask the user about a subtask the user put off and did not drop, and to skip a subtask only when its work is not wanted. In that case the message SHALL wait one pass of the workflow owner. In every case it SHALL wait until the workflow thread is not running. The message SHALL be sent once for the plan as it is, also across a restart; a plan change that brings a subtask back SHALL make the next such moment count again. An archived workflow thread, a thread whose own task is at stage done, and a workflow with no subtask SHALL get no message.

#### Scenario: The workflow thread is told once when no subtask is left to run

- **WHEN** the workflow owner runs over a fake host where the workflow of TASK-1 has TASK-1.2 merged, TASK-1.3 skipped, TASK-1.4 ended without a merge and TASK-1.5 running with its lead in build; then TASK-1.5's lead reaches stage done and the owner runs; then it runs while the workflow thread is running; then it runs with the thread idle; then the workflow thread skips TASK-1.4 and the owner runs twice; then a new owner runs twice over a copy of the saved workflows; then TASK-1.4 is brought back as running and its lead reaches stage done
- **THEN** the workflow thread gets no message while TASK-1.5 runs, none in the first run after it merged, and none while the thread is running, and the workflow is not marked as told
- **AND** in the run with the thread idle it gets exactly one message, from the epic workflow TASK-1, whose lines are "No subtask of the epic workflow for TASK-1 is left to run: 2 merged, 1 skipped, 1 ended without a merge (TASK-1.4).", "A subtask that ended without a merge is still open in the plan. Find out for each one whether its work is still wanted. When the user put it off and did not drop it, ask them. Skip it with update_epic_plan only when its work is not wanted.", "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged." and "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open."; the saved workflow is marked as told, and the workflow as the window sees it has no such mark
- **AND** the skip, the later runs and the new owner send nothing more
- **AND** while TASK-1.4 runs again the mark is gone and nothing is sent; in the first run after its lead reaches stage done the thread gets a second message whose lines are "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 1 skipped." and the last two lines of the first message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "the workflow thread is told once when no subtask is left to run"`

#### Scenario: An archived or ended workflow thread is not told that nothing is left to run

- **WHEN** the workflow owner runs over a fake host with a workflow whose only subtask is merged: once with the workflow thread archived, once with the thread's own task at stage done, and once with a workflow that has no subtask
- **THEN** no message is sent in any of the three
- **AND** the archived thread's workflow is not marked as told, the ended thread's workflow is marked as told, and the workflow with no subtask is not marked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "an archived or ended workflow thread is not told that nothing is left to run"`

#### Scenario: A finished epic ends its own thread on the Done card

- **WHEN** in the desktop app, in a project where `gh` reports no pull request for a branch, the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", confirms the understanding card and the plan card, TASK-1.2's lead reaches stage done, a workflow tick starts TASK-1.3's lead, that lead reaches stage done, and a workflow tick runs; and the scripted model of the workflow thread answers the message that no subtask is left to run by calling `set_stage` with stage "done", the outcome "completed", a reason and a summary
- **THEN** after TASK-1.2 merged, no model request holds a message that no subtask is left to run, and the thread shows no question card
- **AND** after TASK-1.3 merged, the thread shows the card "End The epic as completed?", and after one more tick the model requests hold that message with one text only: "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 0 skipped." and its two following lines
- **AND** after the user picks "Done and archive", the workflow thread is archived
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a finished epic ends its own thread on the Done card"`

### Requirement: The workflow agent's instructions say how to finish the epic

The "workflow agent" section SHALL have a part "Finishing the epic". It SHALL say that pi-gui tells the thread when no subtask is running or waiting any more and cannot tell whether the goal is met; that the epic is over when its goal is met and no subtask is left to run, or when the user says to close it; that the thread then brings the backlog up to date and calls `set_stage` with stage "done", a reason, a summary and the outcome "completed" or "closed"; that each waiting subtask is skipped and each running one ended first; that for a subtask that ended without a merge the thread finds out whether its work is still wanted, asks the user when they put it off and did not drop it, and skips it only when it is not wanted; that the thread never tells the user that the epic is done without that call; that it leaves the thread open and says what is missing when the goal is not met; and what to do when the task lifecycle is not active in the thread's folder.

#### Scenario: The workflow agent is told how to finish the epic

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1 with every type at "ask"
- **THEN** they hold the heading "## Finishing the epic" and, each as a whole line, the bullets that start "- pi-gui tells you when no subtask is running or waiting any more: each one is merged, skipped, or ended without a merge.", "- The epic is over when its goal is met and no subtask is left to run, or when the user says to close it.", "- A subtask that is not finished stops the call from being true. First skip each waiting subtask with update_epic_plan, and have each running lead end its task. For a subtask that ended without a merge, find out whether its work is still wanted: ask the user when they put it off and did not drop it, and skip it only when it is not wanted.", "- Never tell the user that the epic is done, closed or finished without that set_stage call.", "- When the goal is not met, do not end the thread." and "- When set_stage says that the task lifecycle is not active in this folder, this thread has no stage to end."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told how to finish the epic"`

#### Scenario: A thread that runs an epic workflow ends from discuss on the Done card

- **WHEN** a lead whose host says that its thread runs an epic workflow, in a task worktree whose task state is stage discuss with the name "Faster app", with a `gh` that reports no pull request for the branch, calls `set_stage` with stage "done", the outcome "completed", the reason "Every subtask is merged and the goal is met." and the summary "The epic is finished.", and the user approves the card
- **THEN** one card is shown, titled "End Faster app as completed?", with the options "Done and archive" and "Done, keep open"
- **AND** the task state is stage done with that outcome, reason and summary, the thread is named "[Done] Faster app", and the plugin signals once that the task is done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a thread that runs an epic workflow ends from discuss on the Done card"`
