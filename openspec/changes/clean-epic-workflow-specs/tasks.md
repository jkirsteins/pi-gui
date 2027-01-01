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
- [ ] 3.2 `merge-queue`, the order and the steps: every requirement except the ones in 3.3. Proof: `openspec validate merge-queue --type spec` exits 0.
- [ ] 3.3 `merge-queue`, what the user sees (P3): "An approved task's row and thread say it is approved for merge and what it does", "The thread shows its place in the queue", "The sidebar has one Merge queue section for all projects", "The queue keeps its last 10 merges", "A task's row says what its checks are doing", "The queue shows that a failed check waits for a new run". Prove the whole file.

## 4. epic-workflow

Each task takes the requirements it names. Proof of 4.1 to 4.4: `openspec validate epic-workflow --type spec` exits 0. After 4.5, prove the whole file with the two commands above.

- [ ] 4.1 Purpose, plan and start (example 1, P3): "One approval starts an epic workflow", "Plain code decides when a subtask starts", "Each started subtask runs as a normal task lead" (protected), "A thread gets at most one workflow, also from parallel calls", "A thread in a task worktree runs its project's epic", "The runner does not wait for a lead's first run", "Only pi-gui makes a thread a workflow lead", "The plan names each step as a milestone", "A lead started by a thread message leads its task", "An approved plan's tool result says so", "A lifecycle thread confirms an understanding before the plan card", "A workflow lead follows the workflow's rules" (D2, D3).
- [ ] 4.2 Board and sidebar (P3): "The workflow board shows each subtask's state", "Ready designs are approved as a batch", "The board groups subtasks into steps by dependency order", "The board summarises progress and calls out what needs the user", "Hover or focus shows a subtask's related rows", "Merged rows fold inside an open step", "The board lives in a Workflow tab of the side panel", "A workflow thread's sidebar row shows the epic's progress", "A skipped subtask shows as skipped, not as done or failed", "A running subtask's row shows its lead's progress".
- [ ] 4.3 Plan changes and messages: "The workflow thread is told when a subtask ends without a merge" (protected), "The workflow thread changes its plan as Design and plan approval lets it" (keep the name), "The workflow thread adds subtasks of the parent like any plan change", "Plan changes keep milestone names on the right subtasks", "Only a workflow thread that is no subtask lead decides its plan changes", "A saved plan decision always reaches the thread", "A plan change the workflow lead decides shows no card and posts a decision entry", "The workflow thread skips a subtask as a plan change", "The workflow thread is told that it can skip a subtask", "The workflow thread is told when no subtask is left to run".
- [ ] 4.4 Questions, cards and read-only threads (example 3, P3): "A lead's question goes to the workflow thread", "The workflow agent answers only its own leads' questions", "A lead thread asks the user nothing", "Workflow messages show as rows from the epic workflow", "The read-only rule lives in one shared function", "Workflow subtasks are read-only" (keep the name), "A card shown again after a launch is sent and recorded once", "Every choice and confirmation of a lead goes to the workflow lead", "A lead's cards reach the user through the workflow lead", "A subtask lead asks the workflow thread before it merges", "A merge approval says when an agent gave it".
- [ ] 4.5 Instructions and endings: "Finished leads of every outcome are archived with their workers", "An archived closed subtask stays actionable", "The workflow agent's instructions say who decides plan changes", "A workflow thread's system prompt says how the agent stands between the user and the leads", "The workflow agent's instructions say how to finish the epic". Prove the whole file.

## 5. Finish

- [ ] 5.1 Prove all 16 files. This exits 0:

  ```sh
  bash -c 'set -e; for s in epic-workflow merge-queue project-runs sub-thread-cards child-thread-control child-completion-notice child-restart-status child-thread-identity silence-watch same-project-threads start-thread-tool thread-messages base-branch-sync task-pull-requests worker-model-switch task-workers; do openspec validate "$s" --type spec --strict; if grep -n "Verified by" "openspec/specs/$s/spec.md"; then exit 1; fi; done'
  ```

- [ ] 5.2 Prove that nothing else changed. `git diff --name-only $(git merge-base origin/jk HEAD)` shows only the 16 specs and this change folder.
- [ ] 5.3 Prove the protected names. Each command prints 1:
  - `grep -cFx "### Requirement: Each started subtask runs as a normal task lead" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: The workflow thread is told when a subtask ends without a merge" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: The workflow thread changes its plan as Design and plan approval lets it" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: Workflow subtasks are read-only" openspec/specs/epic-workflow/spec.md`
  - `grep -cFx "### Requirement: A second thread for a role is refused" openspec/specs/task-workers/spec.md`
- [ ] 5.4 In the pull request text, give for each file the old and new number of words, requirements and scenarios, and a short list of what was removed or merged and why. Take it from the commit messages. List the answers to D1 to D5 and P1 to P3, and every disagreement found during the build.
