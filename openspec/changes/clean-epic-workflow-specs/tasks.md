# Tasks

Read `design.md` first: `## Method`, the three examples, and the notes for the file you work on. Edit only the 16 specs and this change folder. Make one commit per task. In the commit message body, write one line for each thing you removed or merged, with the reason.

Two commands prove each file. Run them from the root of the worktree, with the spec name as `<name>`:

- `openspec validate <name> --type spec --strict` exits 0.
- `rg -n "Verified by|^Why:|fake |scripted model|data-[a-z]+|\.spec\.ts|acme/|TASK-[0-9]" openspec/specs/<name>/spec.md` prints nothing.

The second one finds common left-overs only. Step 5 of the method is the real check.

## 1. Before the first edit

- [x] 1.1 Commit this change folder.

## 2. Small files

- [x] 2.1 `child-thread-identity` and `child-restart-status`. Prove both.
- [x] 2.2 `worker-model-switch` (D1). Prove it.
- [x] 2.3 `task-workers` (D1, D4, one protected name). Prove it.
- [x] 2.4 `thread-messages` and `same-project-threads`. They own the steer rule and the origin header. Prove both.
- [x] 2.5 `start-thread-tool` (P1, P2). Prove it.
- [x] 2.6 `child-completion-notice`. Prove it.
- [x] 2.7 `child-thread-control` (P2). Prove it.
- [x] 2.8 `silence-watch`. Prove it.
- [x] 2.9 `base-branch-sync` and `task-pull-requests`. Prove both.
- [x] 2.10 `project-runs` (example 2, D5). Prove it.

## 3. Cards and the merge queue

- [x] 3.1 `sub-thread-cards`. It owns the two card tools. Prove it.
- [x] 3.2 `merge-queue`, the order and the steps: every requirement except the ones in 3.3. Proof: `openspec validate merge-queue --type spec` exits 0.
- [x] 3.3 `merge-queue`, what the user sees (P3): "An approved task's row and thread say it is approved for merge and what it does", "The thread shows its place in the queue", "The sidebar has one Merge queue section for all projects", "The queue keeps its last 10 merges", "A task's row says what its checks are doing", "The queue shows that a failed check waits for a new run". Prove the whole file.

## 4. epic-workflow

Each task takes the requirements it names. Proof of 4.1 to 4.4: `openspec validate epic-workflow --type spec` exits 0. After 4.5, prove the whole file with the two commands above.

- [x] 4.1 Purpose, plan and start (example 1, P3): "One approval starts an epic workflow", "Plain code decides when a subtask starts", "Each started subtask runs as a normal task lead" (protected), "A thread gets at most one workflow, also from parallel calls", "A thread in a task worktree runs its project's epic", "The runner does not wait for a lead's first run", "Only pi-gui makes a thread a workflow lead", "The plan names each step as a milestone", "A lead started by a thread message leads its task", "An approved plan's tool result says so", "A lifecycle thread confirms an understanding before the plan card", "A workflow lead follows the workflow's rules" (D2, D3).
- [x] 4.2 Board and sidebar (P3): "The workflow board shows each subtask's state", "Ready designs are approved as a batch", "The board groups subtasks into steps by dependency order", "The board summarises progress and calls out what needs the user", "Hover or focus shows a subtask's related rows", "Merged rows fold inside an open step", "The board lives in a Workflow tab of the side panel", "A workflow thread's sidebar row shows the epic's progress", "A skipped subtask shows as skipped, not as done or failed", "A running subtask's row shows its lead's progress".
- [x] 4.3 Plan changes and messages: "The workflow thread is told when a subtask ends without a merge" (protected), "The workflow thread changes its plan as Design and plan approval lets it" (keep the name), "The workflow thread adds subtasks of the parent like any plan change", "Plan changes keep milestone names on the right subtasks", "Only a workflow thread that is no subtask lead decides its plan changes", "A saved plan decision always reaches the thread", "A plan change the workflow lead decides shows no card and posts a decision entry", "The workflow thread skips a subtask as a plan change", "The workflow thread is told that it can skip a subtask", "The workflow thread is told when no subtask is left to run".
- [x] 4.4 Questions, cards and read-only threads (example 3, P3): "A lead's question goes to the workflow thread", "The workflow agent answers only its own leads' questions", "A lead thread asks the user nothing", "Workflow messages show as rows from the epic workflow", "The read-only rule lives in one shared function", "Workflow subtasks are read-only" (keep the name), "A card shown again after a launch is sent and recorded once", "Every choice and confirmation of a lead goes to the workflow lead", "A lead's cards reach the user through the workflow lead", "A subtask lead asks the workflow thread before it merges", "A merge approval says when an agent gave it".
- [x] 4.5 Instructions and endings: "Finished leads of every outcome are archived with their workers", "An archived closed subtask stays actionable", "The workflow agent's instructions say who decides plan changes", "A workflow thread's system prompt says how the agent stands between the user and the leads", "The workflow agent's instructions say how to finish the epic". Prove the whole file.

## 5. Finish

- [x] 5.1 Prove all 16 files. This exits 0:

  ```sh
  bash -c 'set -e; for s in epic-workflow merge-queue project-runs sub-thread-cards child-thread-control child-completion-notice child-restart-status child-thread-identity silence-watch same-project-threads start-thread-tool thread-messages base-branch-sync task-pull-requests worker-model-switch task-workers; do openspec validate "$s" --type spec --strict; if grep -n "Verified by" "openspec/specs/$s/spec.md"; then exit 1; fi; done'
  ```

- [x] 5.2 Prove that nothing else changed. `git diff --name-only $(git merge-base origin/jk HEAD)` shows only the 16 specs and this change folder.
- [x] 5.3 Prove the protected names. Each command prints 1:
  - `grep -cFx "### Requirement: Each started subtask runs as a normal task lead" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: The workflow thread is told when a subtask ends without a merge" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: The workflow thread changes its plan as Design and plan approval lets it" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: Workflow subtasks are read-only" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: A second thread for a role is refused" openspec/specs/task-workers/spec.md`
- [x] 5.4 In the pull request text, give for each file the old and new number of words, requirements and scenarios, and a short list of what was removed or merged and why. Take it from the commit messages. List the answers to D1 to D5 and P1 to P3, and every disagreement found during the build.

## Review fix round 1

60 of the 63 findings are accepted. Each task gives the exact text. Copy it, and change nothing else. "Next to" marks a loss of the same kind that the review did not list. Indentation of the text blocks is not part of the text. Make one commit per spec file and tick its tasks. In the commit message body, name the finding of each change.

Work from top to bottom inside one file. Prove each file with the two commands of R13.1 for that file.

Refuted, no change:

- F9: "the worker record file does not exist" is how the test checks the rule "nothing is recorded". The new text keeps that rule for helpers and for refused calls.
- F14: the four sentences are in the body, one for each state. The scenario is one case: the sentence belongs to the state. Four scenarios would only say the body again.
- F44: `--repo` with a name is only in the old test data. The old rule has the command without it, and the new text has the same command.

### R1. `worker-model-switch`

- [x] R1.1 (F1) Every refusal says what is wrong and that nothing changed.

  In "Only the lead switches a worker of its task", replace:

  ````markdown
  The result SHALL say what is wrong.
  ````

  with:

  ````markdown
  The result SHALL say what is wrong and that nothing changed.
  ````

  In "A switch needs a reason and a way to ask", replace:

  ````markdown
  The result SHALL say what is wrong.
  ````

  with:

  ````markdown
  The result SHALL say what is wrong and that nothing changed.
  ````

- [x] R1.2 (F2) The pending switch holds the model and the reason.

  In "The lead proposes a worker model switch", replace:

  ````markdown
  An approved switch SHALL be recorded as pending for that worker's session.
  ````

  with:

  ````markdown
  An approved switch SHALL be recorded as pending for that worker's session, with the model and the reason.
  ````

### R2. `sub-thread-cards`

- [x] R2.1 (F3) The message says how to answer.

  In "The entry point decides who decides", replace:

  ````markdown
  answers with `answer_subtask_question`, and uses
  ````

  with:

  ````markdown
  answers with `answer_subtask_question`, `decided_by` `workflow`, a reason, a cost and an impact, and uses
  ````

- [x] R2.2 (F4) The decision entry names the source and the decider.

  In "The agent answers a sub-thread card", replace:

  ````markdown
  in the entry point and in the sub-thread.
  ````

  with:

  ````markdown
  in the entry point and in the sub-thread. The entry SHALL say who decided, the workflow lead or the task lead. The one in the entry point SHALL also name the sub-thread and, in an epic, the subtask.
  ````

- [x] R2.3 (F5, F6, F7) The record of the agent's card, its outcome and the waiting mark. Add both requirements after the changed one.

  Replace the requirement "The user's pick goes on to the card it is about" with:

  ````markdown
  ### Requirement: The user's pick goes on to the card it is about

  When the user picks an option, pi-gui SHALL send that option's answer to the card it is about, once, and record it in both threads as decided by the user.

  #### Scenario: The user picks

  - **WHEN** the user picks an option on the agent's card
  - **THEN** the sub-thread's card closes with that answer and both threads record that the user decided

  ### Requirement: Each thread keeps the record of its own question

  The entry point SHALL hold one question record of the agent's card, open until that card closes, with the sub-thread's label and, in an epic, the subtask. It SHALL hold no record of the sub-thread's question. The sub-thread SHALL hold the record of its own question, with no label.

  #### Scenario: The user picks an option

  - **WHEN** the user picks an option on the agent's card
  - **THEN** the entry point's record shows the label the user picked, and the sub-thread's record shows the answer that was sent

  ### Requirement: The entry point waits for the user only while its own card is open

  The entry point's sidebar row SHALL show waiting while the agent's card is open. A sub-thread's choice or confirmation that was only sent to the agent SHALL NOT mark it.

  #### Scenario: The user answers on the sub-thread instead

  - **WHEN** the user answers the sub-thread's own card while the agent's card is open
  - **THEN** the agent's card closes and the entry point's row does not show waiting
  ````

- [x] R2.4 (F8) The result names the subtask and says where the pick is recorded.

  In "The put tool does not wait for the user", replace:

  ````markdown
  the result says the card is open, not to wait, and that pi-gui sends the pick on by itself
  ````

  with:

  ````markdown
  the result says the card is open, names the subtask in an epic, says not to wait, and says that pi-gui sends the pick on by itself and records it here
  ````

- [x] R2.5 (F10) Order and owner of a text prompt.

  In "A sub-thread's text prompt stays with the user", replace:

  ````markdown
  because an agent cannot answer it.
  ````

  with:

  ````markdown
  because an agent cannot answer it. It SHALL show after the entry point's own cards and SHALL stay the sub-thread's card.
  ````

- [x] R2.6 (F11) Three behaviours become three requirements.

  Replace the requirement "One card takes one answer" with:

  ````markdown
  ### Requirement: A card takes only an answer of its kind

  A choice SHALL take the given text. A confirmation SHALL take "Confirm" or "Decline".

  #### Scenario: A confirmation is answered

  - **WHEN** the entry point answers a confirmation with "Confirm" or "Decline"
  - **THEN** the sub-thread's card is confirmed or declined

  ### Requirement: An answer that cannot be delivered leaves the card open

  When the asking thread rejects the answer, the tool SHALL refuse it with that thread's error, and the card SHALL stay open.

  #### Scenario: The asking thread's runtime rejects the answer

  - **WHEN** the entry point answers and the asking thread rejects it
  - **THEN** the result holds the error and the card stays open

  ### Requirement: One card takes one answer

  Of two answers sent to one card at the same time, exactly one SHALL be accepted.

  #### Scenario: Two answers at once

  - **WHEN** two answers to one card are sent at the same time
  - **THEN** the card is answered once and the other answer is refused
  ````

- [x] R2.7 (F52) The refusal says what to do instead.

  In "Wrong answers are refused", replace:

  ````markdown
  with an error that says the type is set to Ask me,
  ````

  with:

  ````markdown
  with an error that says the type is set to Ask me and to put the card to the user with `put_subtask_question_to_user` first,
  ````

- [x] R2.8 (next to F5) The sub-thread's own card has no sender label.

  In "A sub-thread keeps its own cards", replace:

  ````markdown
  A sub-thread SHALL keep showing its own cards.
  ````

  with:

  ````markdown
  A sub-thread SHALL keep showing its own cards, with no sender label.
  ````

### R3. `base-branch-sync`

- [x] R3.1 (F12) The fetch target is exact.

  In "The fetch updates only the base branch", replace:

  ````markdown
  fetch the base branch from origin into its remote-tracking branch, with
  ````

  with:

  ````markdown
  fetch the base branch from `origin` into `origin/<base>`, also when the base has another upstream, with
  ````

  In "The fetch updates only the base branch", replace:

  ````markdown
  only the remote-tracking base branch moves
  ````

  with:

  ````markdown
  only `origin/<base>` moves
  ````

- [x] R3.2 (F13) The behaviour, not the git arguments.

  In "With the switch off there is no chip and no sync git command", replace:

  ````markdown
  there SHALL be no chip and no `git rev-list --left-right` or `git fetch` for it.
  ````

  with:

  ````markdown
  there SHALL be no chip, and the app SHALL NOT count or fetch the base branch for it.
  ````

  In "With the switch off there is no chip and no sync git command", replace:

  ````markdown
  no chip shows and neither command runs
  ````

  with:

  ````markdown
  no chip shows, and nothing is counted or fetched for it
  ````

- [x] R3.3 (next to F57) Name the cases.

  In "A project with nothing to compare has no status", replace:

  ````markdown
  one of these holds
  ````

  with:

  ````markdown
  the folder is no git repository, its base has no upstream, or its HEAD is detached with no pinned base
  ````

### R4. `child-thread-control`

- [x] R4.1 (F15) Both forms of the id.

  In "Any idle thread under the caller can be archived", replace:

  ````markdown
  SHALL archive each given thread that is idle
  ````

  with:

  ````markdown
  SHALL archive each given thread, named by its session id or as `<workspaceId>:<sessionId>`, that is idle
  ````

- [x] R4.2 (F62) The scenario agrees with the next requirement.

  In "Any idle thread under the caller can be archived", replace:

  ````markdown
  that thread is archived and the others are not
  ````

  with:

  ````markdown
  that thread and every thread under it are archived, and the threads above it are not
  ````

### R5. `same-project-threads`

- [x] R5.1 (F16, F18) The title part is for messages inside one project, and holds the title at send time.

  In "A message to another thread starts with an origin header", replace:

  ````markdown
  `[Message from project "<project>" in thread "<listed id>" titled "<title>"]`, then a blank line.
  ````

  with:

  ````markdown
  `[Message from project "<project>" in thread "<listed id>"]`, then a blank line. Inside one project the header SHALL also hold ` titled "<title>"` before the `]`, with the title the sender has when it sends.
  ````

- [x] R5.2 (F17) What the omitted count covers.

  In "The caller's project is listed before other projects", replace:

  ````markdown
  SHALL keep them.
  ````

  with:

  ````markdown
  SHALL keep them. The count of omitted threads SHALL cover only threads of other projects.
  ````

### R6. `silence-watch`

- [x] R6.1 (F19) A file that is being written.

  In "Only a thread's own entries count as activity", replace:

  ````markdown
  SHALL NOT count.
  ````

  with:

  ````markdown
  SHALL NOT count. A last line that is only half written SHALL be skipped.
  ````

- [x] R6.2 (F54) The text starts with these words and goes on.

  In "The user is told about a stalled task", replace:

  ````markdown
  The notification SHALL read "Task stalled" and
  ````

  with:

  ````markdown
  The notification SHALL start with "Task stalled" and
  ````

- [x] R6.3 (next to F54) "As usual" says nothing.

  In "Work that waits on purpose is not reported", replace:

  ````markdown
  the work is watched as usual
  ````

  with:

  ````markdown
  45 minutes of silence send a message
  ````

### R7. `start-thread-tool`

- [x] R7.1 (F20) The old rule holds for git projects only.

  In "A started thread uses the project's default model and effort", replace:

  ````markdown
  The new thread SHALL use
  ````

  with:

  ````markdown
  In a git project the new thread SHALL use
  ````

  In "A started thread uses the project's default model and effort", replace:

  ````markdown
  calls `start_thread`
  ````

  with:

  ````markdown
  calls `start_thread` in a git project
  ````

### R8. `task-pull-requests`

- [x] R8.1 (F21) A new pull request with no known state makes the folder unknown.

  Replace the requirement "A failed refresh keeps the last known list" with:

  ````markdown
  ### Requirement: A failed refresh keeps the last known list

  A refresh that fails SHALL keep the list the folder reported before, while the state of every pull request of the folder is known. A created pull request whose state was never read SHALL make the folder unknown.

  #### Scenario: gh fails later

  - **WHEN** a folder reports a pull request and the next refresh fails
  - **THEN** it still reports that pull request

  #### Scenario: A new pull request cannot be looked up

  - **WHEN** a folder reports an empty list, a created URL is recorded, and its lookup fails
  - **THEN** the folder reports unknown
  ````

- [x] R8.2 (F22) The first run end refreshes at once when the last refresh is old enough.

  Replace the requirement "Refreshes by run ends are at most once a minute" with:

  ````markdown
  ### Requirement: Refreshes by run ends are at most once a minute

  A run end SHALL refresh its folder at once, unless the folder's last refresh started less than a minute ago. Then all run ends until that minute is over SHALL cause one refresh, when it is over.

  #### Scenario: The last refresh is older than a minute

  - **WHEN** a run ends more than a minute after the folder's last refresh started
  - **THEN** the folder is refreshed at once

  #### Scenario: Several runs end soon after a refresh

  - **WHEN** several runs of a folder end less than a minute after its last refresh started
  - **THEN** they cause one refresh, when that minute is over
  ````

### R9. `project-runs`

- [x] R9.1 (F23) A script shows the command from its file, not the command that runs it. `design.md` example 2 has the same text.

  In "The Run menu lists the scripts of the project folder", replace:

  ````markdown
  Each entry SHALL show its name and command.
  ````

  with:

  ````markdown
  Each script SHALL show its name and its command as the file has it, and each target `make <target>`.
  ````

- [x] R9.2 (F24, F61) The names of the groups, and search as its own requirement.

  Replace the requirement "The Run menu shows and searches the scripts" with:

  ````markdown
  ### Requirement: The Run menu shows the scripts in groups

  The menu SHALL show `Runs in <folder name> on <branch>`, a search field, and the sections Running, Pinned and All scripts. All scripts SHALL have one group per source, named `package.json`, the package's name, or `Makefile`. Without scripts the menu SHALL show `No scripts found in package.json or Makefile`.

  #### Scenario: A project has all three sources

  - **WHEN** the user opens the menu
  - **THEN** All scripts has a group for the root, one for each package and one for the `Makefile`

  ### Requirement: The Run menu searches names and commands

  The search field SHALL leave only the scripts whose name or command contains the typed text.

  #### Scenario: The user searches

  - **WHEN** the user types in the search field
  - **THEN** only the matching scripts stay
  ````

- [x] R9.3 (F25) Active runs count toward the 50.

  In "Saved runs and logs are bounded", replace:

  ````markdown
  The app SHALL keep the newest 50 runs per project, never drop an active run,
  ````

  with:

  ````markdown
  The app SHALL keep 50 runs per project: every active run, then the newest finished ones. It SHALL never drop an active run,
  ````

- [x] R9.4 (F60) Say what shows.

  In "Finished runs keep their output and result after a restart", replace:

  ````markdown
  their rows and output show as before
  ````

  with:

  ````markdown
  each row shows how its run ended, and its output can be read
  ````

### R10. `thread-messages`

- [x] R10.1 (F63) The event counts for a queued user message too.

  In "Each queued thread message is taken once", replace:

  ````markdown
  Each SHALL cause one `queuedMessageStarted` event,
  ````

  with:

  ````markdown
  Each queued message, a user follow-up included, SHALL cause one `queuedMessageStarted` event,
  ````

### R11. `merge-queue`

- [x] R11.1 (F41) What the update message says, and who it is from. Add the second requirement after the first.

  Replace the requirement "A head behind its base is told to update" with:

  ````markdown
  ### Requirement: A head behind its base is told to update

  A head whose branch lacks the base tip, also one that conflicts with it, SHALL go to updating, and its lead alone SHALL get one update message. It SHALL say that the task is at the head of the merge queue, to merge `origin/<base>` into the branch, never to rebase or force-push, and to run no local checks, because CI on the pushed commit is the check.

  #### Scenario: A head lacks the base tip

  - **WHEN** the head's branch is behind or conflicting
  - **THEN** its lead gets that message once

  ### Requirement: The queue's messages come from pi-gui

  A message of the queue SHALL show in the lead's thread as a message from pi-gui.

  #### Scenario: A lead is told to update

  - **WHEN** the update message arrives
  - **THEN** the lead's transcript shows it as from pi-gui
  ````

- [x] R11.2 (F42) The merge message gives the check of the base tip and what to do when it differs.

  Replace the requirement "A head is merged only at the tested commit" with:

  ````markdown
  ### Requirement: A head is merged only at the tested commit

  A head that holds the base tip SHALL go to checks, and to merging when every check passed. Its lead SHALL then get one message to merge with `gh pr merge <pr> --merge --match-head-commit <commit>`.

  #### Scenario: Every check passed

  - **WHEN** the head holds the base tip and its checks passed
  - **THEN** it is at merging and its lead gets the merge message for that commit

  ### Requirement: The lead confirms the base tip before it merges

  The merge message SHALL give the expected base tip, say to read the current one with `git ls-remote origin refs/heads/<base>`, and say not to merge when they differ.

  #### Scenario: The base moved after the checks

  - **WHEN** the lead reads another base tip than the message gives
  - **THEN** the message tells it not to merge
  ````

- [x] R11.3 (F43) The rule of the heading is also in the body.

  In "The queue never merges or edits code", replace:

  ````markdown
  The queue SHALL never run a merge, a push or a git command.
  ````

  with:

  ````markdown
  The queue SHALL never edit code, and SHALL never run a merge, a push or a git command.
  ````

- [x] R11.4 (F45) The order of the lanes.

  In "The sidebar has one Merge queue section for all projects", replace:

  ````markdown
  Open, it SHALL show the lanes and then "Recently merged".
  ````

  with:

  ````markdown
  Open, it SHALL show the lanes and then "Recently merged". The lane whose task joined first SHALL be first, and lanes with no task last.
  ````

- [x] R11.5 (F46) A broken record of checks is not written.

  In "A task's row says what its checks are doing", replace:

  ````markdown
  The record SHALL be saved with the queue.
  ````

  with:

  ````markdown
  The record SHALL be saved with the queue. A write with counts that are not valid SHALL be refused with an error that names `merge-queue.json`.
  ````

- [x] R11.6 (F53) Say what an unqueued lead shows.

  In "An approved task's row and thread say it is approved for merge and what it does", replace:

  ````markdown
  a lead that is not queued is shown as before
  ````

  with:

  ````markdown
  a lead that is not queued shows the stage of its title and its ready mark
  ````

- [x] R11.7 (F56) Two behaviours become two requirements.

  Replace the requirement "Resume restarts a paused lane" with:

  ````markdown
  ### Requirement: Resume restarts a paused lane

  Resume SHALL clear the pause and the count.

  #### Scenario: The user resumes

  - **WHEN** the user resumes a paused lane
  - **THEN** it picks a head again

  ### Requirement: A task that rejoins a paused lane waits

  A fixing task that is green again SHALL rejoin a paused lane as waiting, not as its head.

  #### Scenario: A fixing task turns green during the pause

  - **WHEN** it turns green while the lane is paused
  - **THEN** it waits
  ````

- [x] R11.8 (F57) The scenario excludes the removal, which does send a command.

  In "A task leaves the queue when it is removed, finished or archived", replace:

  ````markdown
  one of these holds for a task
  ````

  with:

  ````markdown
  a task's pull request is merged or closed, its task left monitor or lost its approval, or its thread is archived
  ````

- [x] R11.9 (F58) One or more failed checks.

  In "A waiting task that is not green says its checks", replace:

  ````markdown
  | One failed |
  ````

  with:

  ````markdown
  | At least one failed |
  ````

- [x] R11.10 (F59) Test data leaves the scenarios.

  In "A waiting task says its place", replace:

  ````markdown
  #### Scenario: A green task waits second of four

  - **WHEN** the user looks at it
  - **THEN** its line is "Approved for merge - 2 of 4 in queue"
  ````

  with:

  ````markdown
  #### Scenario: A green task waits

  - **WHEN** a green task waits in a lane that is not paused
  - **THEN** its line gives its place and the number of tasks in the lane's order
  ````

  In "A waiting task says its place", replace:

  ````markdown
  - **WHEN** the task is first of one in a paused lane
  - **THEN** its line is "Approved for merge - 1 of 1 in queue, lane paused"
  ````

  with:

  ````markdown
  - **WHEN** a task waits in a paused lane
  - **THEN** its line gives its place and says that the lane is paused
  ````

  In "A waiting task that is not green says its checks", replace:

  ````markdown
  #### Scenario: Two checks failed

  - **WHEN** it is first of one, all 4 checks ended and "lint" and "unit" failed
  - **THEN** its line is "Approved for merge - 1 of 1 in queue, failing: lint, unit"
  ````

  with:

  ````markdown
  #### Scenario: Some checks failed

  - **WHEN** every check of the task ended and some failed
  - **THEN** its line gives its place and the names of the failed checks
  ````

  In "A head says what its step is doing", replace:

  ````markdown
  - **WHEN** 1 of 4 checks of the head ended
  - **THEN** its line is "Approved for merge - waiting for CI, 1 of 4 checks done"
  ````

  with:

  ````markdown
  - **WHEN** some checks of the head ended
  - **THEN** its line says it waits for CI and how many of its checks are done
  ````

  In "The Merge queue row shows a summary", replace:

  ````markdown
  - **WHEN** one paused lane has two waiting tasks and one fixing
  - **THEN** the text is "Lane paused, 2 waiting, 1 fixing", marked for attention
  ````

  with:

  ````markdown
  - **WHEN** a paused lane has waiting and fixing tasks
  - **THEN** the text gives the paused lane, then the waiting count, then the fixing count, and is marked for attention
  ````

  In "Times since an event read short", replace:

  ````markdown
  - **WHEN** the queue is empty and the last merge was 4 hours ago
  - **THEN** the summary is "Empty - last merge 4 h ago"
  ````

  with:

  ````markdown
  - **WHEN** the queue is empty and the last merge was some hours ago
  - **THEN** the summary gives the time since it in hours
  ````

  In "The summary is drawn as chips", replace:

  ````markdown
  - **WHEN** two tasks are merging and one is waiting
  - **THEN** the row shows two chips, "2" and "1", in different colors
  ````

  with:

  ````markdown
  - **WHEN** tasks are merging and waiting
  - **THEN** the row shows one chip for each of the two counts, in different colors
  ````

### R12. `epic-workflow`

- [x] R12.1 (F55) Example 1 is used as it is written in `design.md`. This takes out "Plain code, not an agent".

  Replace these four requirements with the four of the "After" text of example 1, in the same order: "A subtask starts when its dependencies are settled", "Running subtasks stay within the concurrency", "A subtask's result comes from its lead's task", "A saved result stays".

- [x] R12.2 (F35) Example 3 is used as it is written in `design.md`.

  Replace the requirement "Threads under a task or a workflow are read-only" with the "After" text of example 3.

- [x] R12.3 (F26) Protected requirement: change only the body. Keep its name and scenarios.

  In "Each started subtask runs as a normal task lead", replace:

  ````markdown
  The runner SHALL start each subtask as a thread with no parent thread in a new worktree of the project, branched
  ````

  with:

  ````markdown
  The runner SHALL start each subtask not already done in the backlog as a parentless thread in a new project worktree, branched
  ````

  In "Each started subtask runs as a normal task lead", replace:

  ````markdown
  Each lead SHALL nest under its workflow thread in the sidebar.
  ````

  with:

  ````markdown
  In the sidebar each lead SHALL nest under its workflow thread.
  ````

- [x] R12.4 (F27) A waiting row names the nearest blockers.

  In "A waiting row names its blockers", replace:

  ````markdown
  SHALL name only direct unsettled blockers that the step header does not name,
  ````

  with:

  ````markdown
  SHALL name only direct unsettled blockers that the step header does not name and that no other unsettled blocker of the row waits on, an unknown one by its ID,
  ````

- [x] R12.5 (F28) The hint does not cover the rows.

  In "A step header shows its progress", replace:

  ````markdown
  The hint SHALL stay visible in a narrow board.
  ````

  with:

  ````markdown
  In a narrow board the hint SHALL stay visible and SHALL NOT cover the rows.
  ````

- [x] R12.6 (F29) An open step collapses when it completes.

  In "Step markers and lines show completion", replace:

  ````markdown
  and a complete step SHALL start collapsed.
  ````

  with:

  ````markdown
  and a complete step SHALL start collapsed. An open step SHALL collapse when it becomes complete.
  ````

- [x] R12.7 (F30) Protected requirement: the sender rules go back into it, as more results of its one scenario. Add no scenario. Delete the requirement that took them.

  In "The workflow thread is told when a subtask ends without a merge", replace:

  ````markdown
  which says to ask the user, or to decide when the thread decides its plan changes
  ````

  with:

  ````markdown
  which says to ask the user, or to decide when the thread decides its plan changes
  - **AND** the message is sent as from the epic workflow of the parent task, names the subtask, and names its lead thread as the thread behind it only when there is one
  - **AND** the first message to a lead is sent as from the same epic workflow, names the workflow thread as the thread behind it, and names no subtask
  ````

  Delete the requirement "A workflow message says where it came from".

- [x] R12.8 (F31) Messages are steers: a running thread gets them before its run ends.

  In "The runner does not wait for a lead's first run", replace:

  ````markdown
  on that thread's queue as a thread message,
  ````

  with:

  ````markdown
  on that thread's queue as a steer thread message,
  ````

- [x] R12.9 (F32) The tool's reply says what the user decided.

  Replace the requirement "The user approves a plan change unless the thread decides" with:

  ````markdown
  ### Requirement: The user approves a plan change unless the thread decides

  Unless the thread decides its plan changes, the user SHALL confirm one card, "Change the <ID> workflow?", before anything changes. The reply SHALL say that the user approved the change, or did not approve it.

  #### Scenario: The user approves

  - **WHEN** the user confirms the card of a valid change
  - **THEN** the change is saved and the reply says the user approved it

  #### Scenario: The user declines

  - **WHEN** the user declines the card
  - **THEN** the reply says the user did not approve
  ````

- [x] R12.10 (F33) A change without `edges` keeps the dependencies.

  In "Edges change only for subtasks not started", replace:

  ````markdown
  each subtask not started waits on exactly what the list says
  ````

  with:

  ````markdown
  each subtask not started waits on exactly what the list says

  #### Scenario: A subtask is added without edges

  - **WHEN** a change has `add` and no `edges`
  - **THEN** the added subtask waits on nothing, and every other subtask keeps its dependencies
  ````

- [x] R12.11 (F34) The instructions are in "The workflow agent's instructions say who decides plan changes". This requirement keeps only the tool's description.

  Replace the requirement "The instructions say how a new subtask joins" with:

  ````markdown
  ### Requirement: The plan change tool says it can add a later subtask

  The description of `update_epic_plan` SHALL say that it adds subtasks filed under the parent after the plan was approved.

  #### Scenario: A subtask is filed after the approval

  - **WHEN** an agent reads the tool's description
  - **THEN** the description says the tool can add that subtask
  ````

- [x] R12.12 (F36) No Stop, and only two controls work.

  In "Workflow subtasks are read-only", replace:

  ````markdown
  It SHALL have no "Chat with Lead" button and no control that could send or unlock.
  ````

  with:

  ````markdown
  Only that button and the context meter SHALL be enabled. It SHALL have no "Chat with Lead" or "Stop run" button and no control that could send or unlock.
  ````

- [x] R12.13 (F37) A skip changes nothing else.

  In "The workflow thread skips a subtask as a plan change", replace:

  ````markdown
  it is skipped, and the subtasks that wait on it can start
  ````

  with:

  ````markdown
  it is skipped, every other subtask is unchanged, and the subtasks that wait on it keep that dependency and can start
  ````

- [x] R12.14 (F38) Test data leaves the scenario.

  In "Other text on the merge card approves nothing", replace:

  ````markdown
  #### Scenario: The answer is "Wait for TASK-1.3 first."
  ````

  with:

  ````markdown
  #### Scenario: The answer asks to wait
  ````

  In "Other text on the merge card approves nothing", replace:

  ````markdown
  **WHEN** it arrives
  ````

  with:

  ````markdown
  **WHEN** the answer is free text that asks the lead to wait
  ````

- [x] R12.15 (F39) A workflow with no subtask is not marked.

  In "Some workflows get no such message", replace:

  ````markdown
  An archived thread's workflow SHALL NOT be marked as told; an ended thread's SHALL.
  ````

  with:

  ````markdown
  The workflow of an archived thread, and one with no subtask, SHALL NOT be marked as told; an ended thread's SHALL.
  ````

- [x] R12.16 (F40) The message and the instructions name the tool, and why unfinished subtasks matter.

  In "The message names subtasks that ended without a merge", replace:

  ````markdown
  the message SHALL give their count and IDs and tell the thread
  ````

  with:

  ````markdown
  the message SHALL give their count and IDs, say that they are still open in the plan, and tell the thread
  ````

  In "The message names subtasks that ended without a merge", replace:

  ````markdown
  to skip one only when
  ````

  with:

  ````markdown
  to skip one with `update_epic_plan` only when
  ````

  In "Unfinished subtasks are settled before the epic ends", replace:

  ````markdown
  The part SHALL say to first skip each waiting subtask and have
  ````

  with:

  ````markdown
  The part SHALL say that an unfinished subtask makes the stage call untrue: first skip each waiting subtask with `update_epic_plan` and have
  ````

- [x] R12.17 (F47) What a restored card shows and what a pick leaves behind.

  Replace the requirement "The agent's own card keeps its link after a launch" with:

  ````markdown
  ### Requirement: The agent's own card keeps its link after a launch

  A card the agent wrote for the user, shown again, SHALL keep its question, its options, the reply in text, its decision type, the card it is about and the answer of each option. It SHALL NOT be closed as stale, and its pick SHALL go on with no message to the agent.

  #### Scenario: The user picks on a restored card

  - **WHEN** the user picks an option on the agent's card after a launch
  - **THEN** the card it is about gets that option's answer
  - **AND** the agent's question record shows the picked label, and its thread has no open question, no queued message and no new run
  ````

- [x] R12.18 (F51) Say how the answer finds the card.

  In "A card shown again after a launch is sent and recorded once", replace:

  ````markdown
  `answer_subtask_question` SHALL answer it as before.
  ````

  with:

  ````markdown
  `answer_subtask_question` SHALL answer it by the question id of that message, under the same rules as any other card.
  ````

- [x] R12.19 (F48) Refused and out of date are two cases.

  In "A plan change the workflow lead decides shows no card and posts a decision entry", replace:

  ````markdown
  #### Scenario: A change is refused or out of date

  - **WHEN** it cannot be saved
  - **THEN** no entry is posted, and a stale one says to decide again
  ````

  with:

  ````markdown
  #### Scenario: A change is refused

  - **WHEN** the change is not allowed
  - **THEN** the reply says why, and no entry is posted

  #### Scenario: A change is out of date

  - **WHEN** a subtask's status changed after the tool read the plan and before the save
  - **THEN** no entry is posted, and the reply says that nothing was changed and to decide again
  ````

- [x] R12.20 (F50) The refusal names the parameter too.

  In "A decision needs why, cost and impact", replace:

  ````markdown
  the reply SHALL name the missing fields.
  ````

  with:

  ````markdown
  the reply SHALL name `lead_decisions.design` and the missing fields.
  ````

  In "A decision needs why, cost and impact", replace:

  ````markdown
  it is refused and names "cost"
  ````

  with:

  ````markdown
  it is refused, and the reply names `lead_decisions.design` and "cost"
  ````

- [x] R12.21 (F49) A scenario about instructions says what the instructions say, not what the agent does.

  In "The workflow agent is told how to put a card to the user", replace:

  ````markdown
  #### Scenario: The agent puts a card

  - **WHEN** it follows the section
  - **THEN** the card has these
  ````

  with:

  ````markdown
  #### Scenario: The section is built

  - **WHEN** the section is built
  - **THEN** it says how the card is written, and what to recommend when the work is not needed
  ````

  In "The workflow agent is told how to talk with the user", replace:

  ````markdown
  #### Scenario: The agent has its own question

  - **WHEN** it follows the section
  - **THEN** it uses `ask_user`
  ````

  with:

  ````markdown
  #### Scenario: "Other questions" is "Lead decides"

  - **WHEN** the section is built
  - **THEN** it says that `ask_user` takes the agent's own decision and shows no card
  ````

  In "The workflow agent is told to keep the scope small", replace:

  ````markdown
  #### Scenario: A lead proposes more

  - **WHEN** the agent reads the section
  - **THEN** it holds the lead to that scope
  ````

  with:

  ````markdown
  #### Scenario: The section is built

  - **WHEN** the section is built
  - **THEN** it says these three points
  ````

  In "The agent ends the epic with a stage call", replace:

  ````markdown
  - **WHEN** the agent follows the part
  - **THEN** it ends the thread with that call
  ````

  with:

  ````markdown
  - **WHEN** the part is built
  - **THEN** it says to end the thread with that call
  ````

  In "The agent ends the epic with a stage call", replace:

  ````markdown
  - **WHEN** no subtask is left
  - **THEN** the thread stays open
  ````

  with:

  ````markdown
  - **WHEN** the part is built
  - **THEN** it says to leave the thread open and to say what is missing
  ````

  In "Unfinished subtasks are settled before the epic ends", replace:

  ````markdown
  - **WHEN** subtasks still wait or run
  - **THEN** they are skipped or ended first
  ````

  with:

  ````markdown
  - **WHEN** the part is built
  - **THEN** it says to skip the waiting subtasks and end the running ones before the stage call
  ````

  In "The agent is told what to do without a stage", replace:

  ````markdown
  - **WHEN** `set_stage` answers so
  - **THEN** the agent knows there is nothing to end
  ````

  with:

  ````markdown
  - **WHEN** the part is built
  - **THEN** it says that such a thread has no stage to end
  ````

  In "The workflow lead section says where decisions go", replace:

  ````markdown
  - **WHEN** its run starts
  - **THEN** it learns these points
  ````

  with:

  ````markdown
  - **WHEN** the section is built
  - **THEN** it says these points
  ````

- [x] R12.22 (next to F37) A subtask that was added or removed meanwhile also makes a change out of date.

  In "A plan change that cannot be saved changes nothing", replace:

  ````markdown
  or one where a subtask's status changed after
  ````

  with:

  ````markdown
  or one where the workflow's subtasks or a status changed after
  ````

- [x] R12.23 (next to F51) "As before" says nothing.

  In "A plan change keeps merged and running subtasks", replace:

  ````markdown
  merged and running ones are as before
  ````

  with:

  ````markdown
  merged and running ones keep their status and their lead
  ````

### R13. Prove the round

- [ ] R13.1 All 16 files are valid and have no left-overs. This exits 0 and prints only "is valid" lines:

  ```sh
  bash -c 'set -e; for s in epic-workflow merge-queue project-runs sub-thread-cards child-thread-control child-completion-notice child-restart-status child-thread-identity silence-watch same-project-threads start-thread-tool thread-messages base-branch-sync task-pull-requests worker-model-switch task-workers; do f="openspec/specs/$s/spec.md"; openspec validate "$s" --type spec --strict; if grep -nE "Verified by|^Why:|fake |scripted model|data-[a-z]+|\.spec\.ts|acme/|TASK-[0-9]|as before|as usual|one of these holds|follows the (section|part)" "$f"; then exit 1; fi; done'
  ```

- [ ] R13.2 The five commands of 5.3 each print 1. The protected scenarios are unchanged: each of these prints 1:
  - `grep -cFx "#### Scenario: Leads start in their own worktrees and nest under the workflow" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "#### Scenario: Dependents start after the merge, also after a restart" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "#### Scenario: A failed subtask wakes the workflow thread once" openspec/specs/epic-workflow/spec.md`
- [ ] R13.3 `git diff --name-only $(git merge-base origin/jk HEAD)` shows only the 16 specs and this change folder.
- [ ] R13.4 Push, and update the numbers of words, requirements and scenarios in the pull request text.

## Review fix round 2

All 14 findings (G1 to G14) are accepted. This is the last round. Each task gives the exact text. Copy it, and change nothing else. "Next to" marks a text that the fix would otherwise contradict. Indentation of the text blocks is not part of the text.

First commit `design.md` and `tasks.md` as they are. Then make one commit per spec file and tick its tasks. In the commit message body, name the finding of each change. Work from top to bottom inside one file, and prove each file with the two commands of R13.1 for that file.

The user decided on the three findings that round 1 refuted: F14 is fixed as G1, F44 is fixed as G5, and F9 is closed with no change.

### S1. `base-branch-sync`

- [x] S1.1 (G1) The scenario is one state. The body keeps the four sentences.

  In "Each state has one plain sentence", replace:

  ````markdown
  #### Scenario: A state is described

  - **WHEN** the base is in sync, ahead, behind or diverged
  - **THEN** the sentence for that state is used
  ````

  with:

  ````markdown
  #### Scenario: The base is only ahead

  - **WHEN** the base has commits that its upstream lacks and lacks none of the upstream's
  - **THEN** the sentence says how many commits of the base are not pushed to the upstream
  ````

### S2. `task-pull-requests`

- [x] S2.1 (G2, next to) Unknown is for a folder whose branch was never looked up. A failed lookup later does not make it unknown.

  In "No pull request is reported only when the app is sure", replace:

  ````markdown
  #### Scenario: A lookup fails or never ran

  - **WHEN** a lookup fails, `gh` is missing or no lookup ran yet
  - **THEN** the folder reports unknown, never an empty list
  ````

  with:

  ````markdown
  #### Scenario: No lookup has succeeded yet

  - **WHEN** no lookup of the folder's branch has succeeded yet, for example because `gh` is missing
  - **THEN** the folder reports unknown, never an empty list
  ````

- [x] S2.2 (G2) The rule is for a refresh in which every lookup fails.

  Replace the requirement "A failed refresh keeps the last known list" with:

  ````markdown
  ### Requirement: A failed refresh keeps the last known list

  A refresh in which every lookup fails SHALL NOT change what the folder reports. While the state of a created pull request was never read, the folder SHALL report unknown.

  #### Scenario: gh fails later

  - **WHEN** a folder reports a pull request, no other one is recorded for it, and every lookup of the next refresh fails
  - **THEN** it still reports that pull request

  #### Scenario: A new pull request cannot be looked up

  - **WHEN** a folder reports an empty list, a created pull request whose state was never read is recorded, and its lookup fails
  - **THEN** the folder reports unknown
  ````

- [x] S2.3 (G12) A trigger makes a folder due. While two refreshes run, a due folder waits.

  Replace the requirement "Pull requests are refreshed on clear triggers" with:

  ````markdown
  ### Requirement: Pull requests are refreshed on clear triggers

  A looked-up folder SHALL be due for a refresh when the app first sees it after launch, right away when a new created URL is recorded for it, when a thread in it finishes a run, and every 10 minutes.

  #### Scenario: A URL is recorded

  - **WHEN** a new created URL is recorded for a looked-up folder
  - **THEN** the folder is due for a refresh right away

  #### Scenario: Nothing happens

  - **WHEN** 10 minutes pass without another trigger for a looked-up folder
  - **THEN** the folder is due for a refresh
  ````

  Replace the requirement "Refreshes by run ends are at most once a minute" with:

  ````markdown
  ### Requirement: Refreshes by run ends are at most once a minute

  A run end SHALL make its looked-up folder due for a refresh right away, unless the folder's last refresh started less than a minute ago. Then all run ends until that minute is over SHALL make the folder due once, when it is over.

  #### Scenario: The last refresh is older than a minute

  - **WHEN** a run ends in a looked-up folder more than a minute after the folder's last refresh started
  - **THEN** the folder is due for a refresh right away

  #### Scenario: Several runs end soon after a refresh

  - **WHEN** several runs of a looked-up folder end less than a minute after its last refresh started
  - **THEN** they make the folder due once, when that minute is over
  ````

  In "Lookups are bounded", replace:

  ````markdown
  At most two refreshes SHALL run at the same time. A created
  ````

  with:

  ````markdown
  At most two refreshes SHALL run at the same time. While two run, the refresh of a due folder SHALL wait its turn. A created
  ````

### S3. `silence-watch`

- [x] S3.1 (G11) Each scenario says which waits hold and that the silent period is long enough.

  In "Work that waits on purpose is not reported", replace:

  ````markdown
  #### Scenario: The work waits

  - **WHEN** one of these waits lasts
  - **THEN** nothing is sent, and 45 minutes of silence after it ends one message is sent

  #### Scenario: The merge queue entry is at "fixing"

  - **WHEN** the lead's merge queue entry is at the step "fixing"
  - **THEN** 45 minutes of silence send a message
  ````

  with:

  ````markdown
  #### Scenario: The work waits

  - **WHEN** watched work waits for one or more of these reasons, and then writes nothing for 45 minutes with none of them left
  - **THEN** nothing is sent during the wait, and one message is sent after those 45 minutes

  #### Scenario: The merge queue entry is at "fixing"

  - **WHEN** the lead's merge queue entry is at the step "fixing", the work has no other reason to wait, and its silent period reaches 45 minutes
  - **THEN** one message is sent
  ````

### S4. `project-runs`

- [x] S4.1 (G10) The WHEN names the three sources.

  In "The Run menu shows the scripts in groups", replace:

  ````markdown
  - **WHEN** the user opens the menu
  - **THEN** All scripts has a group for the root, one for each package and one for the `Makefile`
  ````

  with:

  ````markdown
  - **WHEN** a project has scripts in its root, in its packages and in its `Makefile`, and the user opens the menu
  - **THEN** All scripts has a group for the root, one for each of those packages and one for the `Makefile`
  ````

### S5. `sub-thread-cards`

- [ ] S5.1 (G9) Other cards and text prompts still mark the entry point. The old name said that only its own card does.

  Replace the requirement "The entry point waits for the user only while its own card is open" with:

  ````markdown
  ### Requirement: A card sent only to the agent does not mark the entry point as waiting

  The entry point's sidebar row SHALL show waiting while the agent's card is open. A sub-thread's choice or confirmation that was only sent to the agent SHALL NOT mark it.

  #### Scenario: The user answers on the sub-thread instead

  - **WHEN** the user answers the sub-thread's own card while the agent's card about it is open, and nothing else in the entry point or under it waits for the user
  - **THEN** the agent's card closes and the entry point's row does not show waiting
  ````

### S6. `merge-queue`

- [ ] S6.1 (G5) The re-run goes to the repository of the failed run.

  In "A failed check of the head is re-run once", replace:

  ````markdown
  with `gh run rerun <run> --failed`, and the old
  ````

  with:

  ````markdown
  with `gh run rerun <run> --failed`, in the repository of that run, and the old
  ````

- [ ] S6.2 (G8) A queued lead and a lead that is not queued are two cases. Only a lead titled Ready has the ready mark.

  In "An approved task's row and thread say it is approved for merge and what it does", replace:

  ````markdown
  - **WHEN** a queued lead is titled with the stage Ready or Merge
  - **THEN** it shows "Queued" and is not marked ready, and a lead that is not queued shows the stage of its title and its ready mark
  ````

  with:

  ````markdown
  - **WHEN** a lead titled with the stage Ready or Merge is in the queue and its pull request is not merged
  - **THEN** it shows "Queued" and is not marked ready

  #### Scenario: A lead that is not queued

  - **WHEN** a lead titled with the stage Ready is not in the queue, its pull request is not merged, and its row has no mark that goes before the ready mark
  - **THEN** it shows "Ready" and is marked ready
  ````

- [ ] S6.3 (G6) Every lane with tasks has its place in the order. The place of a lane with no task goes out, because the old spec does not give it.

  In "The sidebar has one Merge queue section for all projects", replace:

  ````markdown
  The lane whose task joined first SHALL be first, and lanes with no task last.
  ````

  with:

  ````markdown
  Lanes with tasks SHALL be in the order in which the earliest task of each joined.
  ````

### S7. `epic-workflow`

- [ ] S7.1 (G13, next to) Only the backlog state at the time a subtask enters the plan counts.

  In "A subtask starts when its dependencies are settled", replace:

  ````markdown
  A dependency that was already done in the backlog SHALL count as merged.
  ````

  with:

  ````markdown
  A dependency that was already done in the backlog when it entered the plan SHALL count as merged.
  ````

  In "Each started subtask runs as a normal task lead", replace:

  ````markdown
  The runner SHALL start each subtask not already done in the backlog as a parentless thread in a new project worktree, branched from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name the subtask's backlog ID.
  ````

  with:

  ````markdown
  The runner SHALL start each subtask not done in the backlog when it entered the plan as a parentless thread in a new project worktree, from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name its backlog ID.
  ````

- [ ] S7.2 (G14) A saved failure stays when its lead is open again or its task state is gone. These are also the "After" texts of example 1.

  Replace the requirement "A subtask's result comes from its lead's task" with:

  ````markdown
  ### Requirement: A subtask's result comes from its lead's task

  A started subtask with no saved result SHALL be merged when its lead's task is done, with or without a merged pull request, and failed when that task was closed. Until then it SHALL be running. A subtask whose lead cannot start SHALL be failed.

  #### Scenario: The lead's task is completed without a merge

  - **WHEN** the lead's task of a running subtask ends with the outcome completed
  - **THEN** the subtask is merged

  #### Scenario: The lead's task is closed

  - **WHEN** the lead's task of a running subtask ends with the outcome closed
  - **THEN** the subtask is failed
  ````

  Replace the requirement "A saved subtask result is final, except a failed one" with:

  ````markdown
  ### Requirement: A saved subtask result is final, except a failed one

  pi-gui SHALL save each result. A saved merged or skipped result SHALL never change. The lead's task SHALL change a saved failed result only to merged, when that task is later done and not closed.

  #### Scenario: A failed subtask's lead finishes after all

  - **WHEN** a subtask is saved as failed and its lead's task then ends without being closed
  - **THEN** the subtask is merged

  #### Scenario: A failed subtask's lead is open again

  - **WHEN** a subtask is saved as failed and its lead's task is then open again or its state is gone
  - **THEN** the subtask stays failed

  #### Scenario: The lead's task changes after the merge

  - **WHEN** a subtask is saved as merged or skipped and its lead's task state then changes or is gone
  - **THEN** the saved result stays
  ````

- [ ] S7.3 (G3) The whole header ends above the rows, not only its hint.

  In "A step header shows its progress", replace:

  ````markdown
  In a narrow board the hint SHALL stay visible and SHALL NOT cover the rows.
  ````

  with:

  ````markdown
  In a narrow board the hint SHALL stay visible inside the header, and the whole header SHALL end above the step's first row.
  ````

- [ ] S7.4 (G7) The card keeps the possibility of a reply in text. The pick adds nothing to the thread, and it does not clear other cards or messages.

  In "The agent's own card keeps its link after a launch", replace:

  ````markdown
  its options, the reply in text, its decision type,
  ````

  with:

  ````markdown
  its options, the possibility to reply in text, its decision type,
  ````

  In "The agent's own card keeps its link after a launch", replace:

  ````markdown
  - **WHEN** the user picks an option on the agent's card after a launch
  - **THEN** the card it is about gets that option's answer
  - **AND** the agent's question record shows the picked label, and its thread has no open question, no queued message and no new run
  ````

  with:

  ````markdown
  - **WHEN** the user picks an option on the agent's card after a launch, while the card it is about is open
  - **THEN** the card it is about gets that option's answer
  - **AND** the agent's card closes, its question record shows the picked label, and the pick queues no message and starts no run in the agent's thread
  ````

- [ ] S7.5 (G4) An archived thread or an empty workflow is not marked as told. The rule for a thread at done leaves these two out.

  Replace the requirement "Some workflows get no such message" with:

  ````markdown
  ### Requirement: Some workflows get no such message

  An archived workflow thread, a thread whose own task is at stage done, and a workflow with no subtask SHALL get no message. The workflow of an archived thread, and one with no subtask, SHALL NOT be marked as told. The workflow of a thread at done SHALL be marked as told when the thread is not archived, the workflow has subtasks and none is left to run.

  #### Scenario: The thread is archived or done

  - **WHEN** no subtask is left to run, and the workflow thread is archived or its own task is at stage done
  - **THEN** no message is sent
  ````

### S8. Prove the round

- [ ] S8.1 The command of R13.1 exits 0 and prints only "is valid" lines.
- [ ] S8.2 The commands of R13.2 each print 1.
- [ ] S8.3 The command of R13.3 shows only the 16 specs and this change folder.
- [ ] S8.4 Push, and update the numbers of words, requirements and scenarios in the pull request text.
