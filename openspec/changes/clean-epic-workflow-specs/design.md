# Design: clean up the specs of the epic workflow area

The implementer does the work in this order: read `## Method`, read the three examples, then do the tasks in `tasks.md`. `## Notes per file` says what is special in each file.

## Method

Work on one requirement at a time. Do not write from memory: keep the old text open.

### Step 1: list the rules

Read the requirement and all its scenarios. Write a list of each product rule in them, and mark the rules that only a scenario states. Write down the limits of each rule too: "in a git project", "only other projects", "when the user removes it". A rule can hide in test data: a `Makefile` line in a test can be the only place that says "variable assignments are not targets".

These are product rules. Keep them:

- What the user or an agent sees, and when.
- Who may do something, and what is refused.
- Limits, order and time: "45 minutes", "the newest 50 runs", "in ordinal order".
- What happens on failure, after a restart, and when two things happen at once.
- What is saved, and what is never changed.

These are test mechanics. Remove them:

- Test data: `TASK-1.2`, `PR #21`, `acme/widgets`, model names, session ids, made-up questions.
- Test set-up: a fake host, a fake `gh`, a scripted model, a fake clock, "the runner runs once".
- Lists of inputs with a list of outputs "in order".
- Selectors, CSS classes, test ids and `data-` attributes.
- Names of functions and source files, and which function was called how often.
- Waiting times and poll limits that only a test uses.
- `Verified by` lines and test commands.

Not sure which one it is? Treat it as a product rule and keep it.

### Step 2: decide about exact text

Keep an exact text only when it is the contract itself:

- A tool name, a tool parameter, a command, a flag, an event name or a saved file name that another part reads.
- A short text the user reads, such as a button, a status or an error message. State it once, in the requirement.

Otherwise say what the text tells the reader. First list each fact and instruction in the text: who it is from, what to do, with which tool, parameter or command, what to check, and when to stop. The new text keeps each of them. The same holds for the result of a tool and for a refusal. Write "the message names the silent threads and says it may be a false alarm". Do not quote the sentence.

### Step 3: write the requirements

- One requirement states one behaviour. If the name needs "and" to be true, split it.
- The body has at most 500 characters. Strict validation counts the whole body up to the first scenario, lists included. Split a longer body. Do not move a rule into a scenario only to make the body shorter.
- Each requirement has SHALL or MUST and at least one scenario.
- Say what the product does. Do not say how the code does it, and do not say "as before", "now" or "no longer".
- Remove `Why:` lines. First move any rule they hold into the body.
- State a rule that several places use once, in its own requirement. Explain a term that the file uses often in `## Purpose`. Add no new `##` section.

### Step 4: write the scenarios

- One scenario covers one case: one WHEN and one THEN.
- Use AND only to add to the same condition or the same result.
- Write a scenario for the normal case and for each important edge case. Inputs with the same result share one scenario.
- A scenario about instructions or a message says what the text says. It does not say that the agent obeys.
- Say the result itself. Do not write "as before", "as usual" or "one of these holds".
- Use general words, also in the scenario's name: "a subtask", "the newest record". Use a number only when it is the limit itself.
- A scenario that only says the body again in other words is enough for the normal case. Do not write a second one.

### Step 5: check

- Go through the list from step 1 with the old text open. Write next to each rule where it is in the new text. A rule without a place is lost. Compare its limits too: a rule that became wider or narrower is changed.
- Read each scenario alone. The WHEN is enough to make the THEN true, also when several cases hold at once: several cards, a second reason to wait, no free place.
- Read the new requirements of the file together. No two of them contradict each other.
- Each rule is in the new text, or it is in `## Proposed rule drops` and the user said yes.
- The smallest text that keeps every rule wins. There is no word target.
- Write one line for the commit message body for each thing you removed or merged, with the reason. The pull request uses these lines.

### Why the review found losses

The first review found 63 problems. 62 of them were right, and the user closed one with no change. The method caused most of them. Step 1 did not ask for a written list, so step 5 had nothing to check against, and rules that only a scenario stated were lost. Step 2 said to describe a message, but not to keep each instruction in it, so tool names, parameters and checks were lost. No step compared the limits of a rule, so some rules became wider. No step covered scenarios about instructions, and the left-over search did not look for "as before". Steps 1, 2, 4 and 5 now say this.

The second review found 14 problems. Most of them were a WHEN that was too short for its THEN, or a rule that did not hold when several cases were true at once. Step 5 now has a check for this.

### When something is wrong

- A spec rule looks different from the app: do not change the meaning. Keep the old rule and report it to the lead.
- You want to drop a rule that is not in `## Proposed rule drops`: keep it and report it to the lead.

## Example 1: a list of inputs and outputs becomes cases

From `epic-workflow`.

Before:

````markdown
### Requirement: Plain code decides when a subtask starts

Pure functions SHALL decide starts and results. A subtask SHALL start only when it has no lead, every dependency is merged or skipped, and the workflow thread is not archived. At most `concurrency` subtasks SHALL run, in ordinal order. A lead at done is merged, or failed when its outcome is closed. A lead that cannot start is failed. A saved merged or skipped result SHALL never change. A saved failed one SHALL become merged when its lead is at done and not closed. Results SHALL be saved.

#### Scenario: Start and wait decisions

- **WHEN** the start function is given: a subtask whose dependency is running; a subtask whose dependency is merged; a subtask whose dependency failed; a subtask whose dependency is skipped; a subtask whose dependency was done in Backlog.md before the run; four startable subtasks with concurrency 3 and one subtask already running; and a startable subtask in a workflow whose thread is archived
- **THEN** it starts, in order: none; that subtask; none; that subtask; that subtask; the two startable subtasks with the lowest ordinals; none

#### Scenario: A subtask's result comes from its lead's task state

- **WHEN** the result function is given, for a subtask saved as running: a lead task state at stage monitor, at stage done with no outcome, at stage done with outcome closed, and at stage done with outcome completed; for a subtask saved as merged: no task state, and a task state at stage done with outcome closed; for a subtask saved as failed: a task state at stage done with outcome completed, a task state at stage done with no outcome, a task state at stage discuss, and no task state; for a subtask saved as skipped: no task state, a task state at stage done with outcome closed, and a task state at stage done with outcome completed
- **THEN** the results are, in order: running, merged, failed, merged, merged, merged, merged, merged, failed, failed, skipped, skipped, skipped

#### Scenario: A completed subtask counts as merged, also in a record saved before

- **WHEN** the runner runs once over a workflow with concurrency 3 in which TASK-1.2 is saved running and its lead's task state is at done with outcome completed and reason "already on the base", TASK-1.3 is saved failed with a lead whose task state is at done with outcome completed, TASK-1.4 waits on TASK-1.2, and TASK-1.5 waits on TASK-1.3
- **THEN** TASK-1.2 and TASK-1.3 are saved merged, TASK-1.4 and TASK-1.5 each have a lead, and the workflow thread got exactly two messages
- **AND** one message contains "TASK-1.2", "without a merge", "already on the base" and "TASK-1.4"; the other contains "TASK-1.3", "without a merge" and "TASK-1.5"; neither contains "ask_user"
````

After:

````markdown
### Requirement: A subtask starts when its dependencies are settled

pi-gui SHALL start a lead for a subtask only when the subtask has no lead, every subtask it waits on is merged or skipped, and the workflow thread is not archived. A dependency that was already done in the backlog when it entered the plan SHALL count as merged.

#### Scenario: Every dependency is settled

- **WHEN** every subtask that a waiting subtask depends on is merged or skipped
- **THEN** the waiting subtask can start

#### Scenario: A dependency is running or failed

- **WHEN** a waiting subtask depends on a subtask that is running or failed
- **THEN** the waiting subtask does not start

#### Scenario: The workflow thread is archived

- **WHEN** the workflow thread is archived
- **THEN** no further subtask starts

### Requirement: Running subtasks stay within the concurrency

At most the plan's concurrency of subtasks SHALL run at once. Free places SHALL go to the subtasks that can start, in ordinal order.

#### Scenario: More subtasks can start than there are free places

- **WHEN** more subtasks can start than the concurrency leaves room for
- **THEN** the ones with the lowest ordinals start, and the others wait

### Requirement: A subtask's result comes from its lead's task

A started subtask with no saved result SHALL be merged when its lead's task is done, with or without a merged pull request, and failed when that task was closed. Until then it SHALL be running. A subtask whose lead cannot start SHALL be failed.

#### Scenario: The lead's task is completed without a merge

- **WHEN** the lead's task of a running subtask ends with the outcome completed
- **THEN** the subtask is merged

#### Scenario: The lead's task is closed

- **WHEN** the lead's task of a running subtask ends with the outcome closed
- **THEN** the subtask is failed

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

What happened to each part:

| Old part | Result |
|---|---|
| "Pure functions SHALL decide" | Removed. It says how the code is built (drop P3). |
| Four rules in one body: start, limit, result, saved result | Split into four requirements. |
| Dependency running, or failed | One scenario, because the result is the same. |
| Dependency merged, or skipped | One scenario. |
| Dependency done in the backlog before the run | Kept as a rule in the body. |
| Four startable subtasks, concurrency 3, one running | Kept as the case "more can start than there are free places". The numbers are test data. |
| 13 lead states with 13 results "in order" | Merged into five scenarios and the sentence "Until then it SHALL be running". |
| `TASK-1.2` to `TASK-1.5` and "already on the base" | Removed. Test data. |
| The message text in the last scenario | Kept where it belongs: "The workflow thread is told when a subtask ends without a merge". |

## Example 2: rules hidden in test data come out

From `project-runs`.

Before:

````markdown
### Requirement: Scripts are discovered from package.json and the Makefile

The app SHALL list a project folder's root `package.json` scripts, the scripts of each workspace package in its `pnpm-workspace.yaml`, and the targets on simple rule lines of its root `Makefile`, each with its name and command. Root scripts SHALL run with pnpm when the `packageManager` field names pnpm or `pnpm-lock.yaml` exists, else with npm. Workspace scripts SHALL run with `pnpm --filter <name>`, targets with `make`. A changed file SHALL show the next time the scripts are listed.

#### Scenario: Scripts come from the root, the pnpm workspace packages and the Makefile

- **WHEN** the scripts are listed for a folder whose `package.json` has `"packageManager": "pnpm@10.0.0"` and the scripts `build` (`tsc -b`) and `dev` (`vite`), whose `pnpm-workspace.yaml` lists `packages/*` and `tools`, with `packages/web/package.json` named `@acme/web` with the script `dev` (`vite --port 4173`), `tools/package.json` named `tools` with the script `gen` (`node gen.js`), `packages/empty/` without a `package.json`, and a `Makefile` with the lines `PBXPROJ := App.xcodeproj/project.pbxproj`, `.PHONY: build test`, `build: deps`, a tab-indented recipe line `cc -o x: y`, `test lint: build`, `%.o: %.c` and `.hidden:`; and then `"lint": "eslint ."` is added to the root `package.json` and the scripts are listed again
- **THEN** the first list holds, in this order, the root scripts `build` (runs `pnpm run build`, shows `tsc -b`) and `dev`, the `@acme/web` script `dev` (runs `pnpm --filter @acme/web run dev`, shows `vite --port 4173`), the `tools` script `gen`, and the Makefile targets `build`, `test` and `lint` (each runs and shows `make <target>`); the second list also holds the root script `lint`

#### Scenario: pnpm is used when the folder says so, npm otherwise

- **WHEN** the scripts are listed for four folders: one whose `package.json` has `"packageManager": "pnpm@10.0.0"` and the script `x`, and no lockfile; one with the script `x` and only `pnpm-lock.yaml`; one with the script `x` and only `package-lock.json`; and one with no `package.json` and a `Makefile` with the target `lint`
- **THEN** `x` runs as `pnpm run x`, `pnpm run x` and `npm run x`; the last folder lists only the Makefile target `lint`
````

After:

````markdown
### Requirement: The Run menu lists the scripts of the project folder

The app SHALL list the scripts of the root `package.json`, then those of each named package in `pnpm-workspace.yaml`, then the targets of the root `Makefile`. Each script SHALL show its name and its command as the file has it, and each target `make <target>`. A workspace folder without a `package.json` SHALL add nothing. A changed file SHALL show the next time the scripts are listed.

#### Scenario: A project has all three sources

- **WHEN** a project folder has root scripts, workspace packages with scripts and a `Makefile`
- **THEN** the list holds the root scripts, then the scripts of each package, then the targets

#### Scenario: A script is added

- **WHEN** a script is added to a listed file and the scripts are listed again
- **THEN** the new script is in the list

### Requirement: Makefile targets come from simple rule lines

The app SHALL list every target that a simple rule line names, also when one line names several. Variable assignments, recipe lines, pattern rules and names that start with a dot SHALL NOT be listed.

#### Scenario: A Makefile has more than simple rules

- **WHEN** a `Makefile` has simple rules, a variable assignment that uses `:=`, a recipe line with a colon, a pattern rule and `.PHONY`
- **THEN** only the targets of the simple rules are listed

### Requirement: A script runs with its project's tool

Root scripts SHALL run with pnpm when the `packageManager` field names pnpm or `pnpm-lock.yaml` exists, else with npm. Workspace scripts SHALL run with `pnpm --filter <name>`, and targets with `make`.

#### Scenario: The folder says it uses pnpm

- **WHEN** `packageManager` names pnpm, or only `pnpm-lock.yaml` is there
- **THEN** a root script runs with pnpm

#### Scenario: Nothing says pnpm

- **WHEN** neither sign of pnpm is there
- **THEN** a root script runs with npm
````

What happened to each part:

| Old part | Result |
|---|---|
| The order of the three sources, only in "in this order" | Now a rule in the body. |
| `packages/empty/` without a `package.json` | Now a rule: such a folder adds nothing. |
| "each workspace package" | Now "each named package" (D5). |
| The `Makefile` lines `:=`, `.PHONY`, a recipe line, `%.o: %.c`, `.hidden:` | Now one requirement that says which lines give targets. |
| `test lint: build` | Now "also when one line names several". |
| "runs `pnpm run build`, shows `tsc -b`" | Now a rule: a script shows its command as the file has it. |
| `vite --port 4173`, `@acme/web`, `tsc -b` | Removed. Test data. |
| Four folders for pnpm and npm | Two scenarios: a sign of pnpm, or none. |

## Example 3: a rule about code becomes a rule about behaviour

From `epic-workflow`.

Before:

````markdown
### Requirement: The read-only rule lives in one shared function

`readOnlyEntryOf` in `apps/desktop/contracts/task-threads.ts` SHALL say whether a thread is read-only and which thread the user chats with instead. It SHALL return the workflow thread (kind "workflow") when the thread's top thread leads a node of a workflow, whatever its status. Else it SHALL return the task lead (kind "lead") for a task thread other than its lead. Else it SHALL return undefined. The composer SHALL take its task and workflow read-only decisions from it.

#### Scenario: Each kind of thread gets its read-only entry

- **WHEN** `readOnlyEntryOf` gets a state with a workflow thread W in a primary workspace; a workflow node with status "merged" whose lead L lives in a workspace with `kind: "worktree"` and `usesOpenSpec: true`; in L's workspace an implementer I (link from L with `role: "implementer"`), a helper H (link from L with no `role`) and a helper HH of I (link from I with no `role`); a task lead T in a second workspace with `kind: "worktree"` and `usesOpenSpec: true`, in no workflow, with an implementer TI (link from T with `role: "implementer"`); and a plain thread P in the primary workspace with a child PC (link from P with no `role`)
- **THEN** for L, I, H and HH it returns `{ kind: "workflow", thread: W }`
- **AND** for TI it returns `{ kind: "lead", thread: T }`
- **AND** for W, T, P and PC it returns undefined
````

After:

````markdown
### Requirement: A read-only thread names the thread the user chats with

Every thread of a workflow subtask SHALL be read-only and name the workflow thread, whatever the subtask's status. In a task outside a workflow, every thread except the task lead SHALL be read-only and name the task lead. No other thread SHALL be read-only by this rule.

#### Scenario: A thread of a workflow subtask

- **WHEN** the user opens a subtask lead, or a worker or helper at any depth under it, also after the subtask ended
- **THEN** the thread is read-only and names the workflow thread

#### Scenario: A worker of a task outside a workflow

- **WHEN** the user opens a worker or helper of a task that is in no workflow
- **THEN** the thread is read-only and names the task lead

#### Scenario: A thread that leads, or is in no task

- **WHEN** the user opens a workflow thread, a task lead outside a workflow, or a thread or child thread that is in no task
- **THEN** the thread is not read-only by this rule
````

What happened to each part:

| Old part | Result |
|---|---|
| The function name, its file and its return values | Removed. They say how the code is built (drop P3). |
| "whatever its status", and the saved status "merged" in the test | Kept. Read-only also holds after the subtask ended. |
| A helper of a worker | Kept as "at any depth". |
| A child of a plain thread is not read-only | Kept. It is an easy case to get wrong. |
| W, L, I, H, HH, T, TI, P, PC | Removed. Test data. |

Use the "After" texts of all three examples in the specs as they are. They pass strict validation.

## Names that must stay

Open pull requests change some of these requirements. `openspec archive` finds a changed requirement by its exact name. It also stops when the main spec has a scenario name that the changed block does not have.

For the three requirements in this table:

- Keep the requirement name.
- Use only scenario names that are there today. You may remove a scenario. You may not rename one or add one.
- Do not move a rule out of them into another requirement. Make the text shorter in place.

| Spec | Requirement | Pull request |
|---|---|---|
| `epic-workflow` | Each started subtask runs as a normal task lead | 257 |
| `epic-workflow` | The workflow thread is told when a subtask ends without a merge | 257 |
| `task-workers` | A second thread for a role is refused | 180 |

In the second one, merge the scenario "A failed subtask's message tells a thread that decides its plan changes to decide" into "A failed subtask wakes the workflow thread once". Pull request 257 does not know the first name.

Also keep these names:

- `epic-workflow`, "Workflow subtasks are read-only": the spec `remote-client-core` has the same words.
- `epic-workflow`, "The workflow thread changes its plan as Design and plan approval lets it". Pull request 257 uses its older name, "The workflow thread changes its plan after the user approves". That pull request must be updated anyway. This change does not fix it.

Pull request 341 and the other parts of 180 and 257 only add requirements. They need nothing from this change.

Do not use these names for a new requirement, because open pull requests add them:

- `epic-workflow`: "A failed or running subtask can be retried with a fresh lead"
- `child-thread-control`: "A plugin can have its thread's direct child archived"
- `task-workers`: "A helper is archived once it has reported", "Entering Merge archives the designer and the reviewer", "A review fix round gets a fresh implementer", "A lead can start a helper on a chosen model and effort", "Bad helper settings are refused before any card", "A helper's chosen settings hold from its first run"

## Where a spec and the app disagree

Every row has an answer. Follow the last column.

| Id | Spec says | App does | Recommended | Answer |
|---|---|---|---|---|
| D1 | `worker-model-switch`: "Only the user's yes switches a worker". `task-workers` ("A worker keeps its role when it gets more work"): "a switch the user confirmed". | When "Worker model switch" is set to "Lead decides", the lead switches the model with no card (`plugins/lifecycle/extensions/lifecycle.ts`, `switch_worker_model`). The spec `lead-decisions` says the same as the app. | Follow the app: only an approved switch counts. The user approves it on the card, or the lead decides it when that setting is "Lead decides" (see `lead-decisions`). | Follow the app. Decided by the workflow lead. |
| D2 | `epic-workflow` ("A workflow lead follows the workflow's rules"): the answers to all cards of a subtask lead "count as the user's". | Only answers to `ask_user` questions count as the user's (`plugins/lifecycle/prompts/workflow-lead.md`). A merge approval that an agent gave is recorded as an agent's. The same spec says so in "A merge approval says when an agent gave it". | Follow the app. | Follow the app. Decided by the workflow lead. |
| D3 | `epic-workflow` ("A workflow lead follows the workflow's rules"): each lead starts with the flag `pi-gui-workflow-lead`. | The flag is set only while the built-in `pi-gui-lifecycle` is on (`child-parent-flag.ts`). A scenario of "Only pi-gui makes a thread a workflow lead" in the same spec says so too. | Follow the app: add "while the `pi-gui-lifecycle` built-in is enabled". | Follow the app. Decided by the workflow lead. |
| D4 | `task-workers`, Purpose: the worker roles are implementer, reviewer and PR Babysitter. | The designer is a worker role too. `worker-model-switch` lists it. | Follow the app: add the designer. | Follow the app. Decided by the workflow lead. |
| D5 | `project-runs`: the scripts of each workspace package in `pnpm-workspace.yaml` are listed. | A package without a name is left out. A `!` pattern is ignored, so an excluded package is still listed. A `**` pattern finds nothing (`script-discovery.ts`). | Keep the spec. File a backlog bug for `!` and `**`. | Keep the spec. TASK-580 fixes `!` and `**`. Decided by the workflow lead. The new text says "each named package", because a package without a name cannot be run by name (the designer chose this, the lead allowed it). |

The designer checked limits, user texts and rules that looked old. The designer did not check every rule against the code. More disagreements can come up in the build.

## Proposed rule drops

The user said yes to all three.

| Id | What goes | Where | Why | Answer |
|---|---|---|---|---|
| P1 | The whole requirement "The real app reports its start_thread starts as started" | `start-thread-tool` | It is about four runs of one test file and a 60 second wait in a test. The product rule stays in "A started thread whose events reach the app late is reported as started". | Yes, drop it. Decided by the user. |
| P2 | Rules that only forbid an old wording or an old option: the archive tool does not say "completed", the stop tool does not say that a stop makes a child ready to archive, `send_message_to_thread` has no `urgent` option, `start_thread` has no `kind` | `child-thread-control`, `start-thread-tool` | They describe an old change, not the product. What the tools say today stays. | Yes, drop it. Decided by the user. |
| P3 | Rules about how the code is built or marked: "pure functions", `readOnlyEntryOf` and its file, `data-relation`, `data-activity`, `workflow-done-fold`, `merge-queue-chip-<kind>` | `epic-workflow`, `merge-queue` | The user cannot see them. What they do stays: which threads are read-only, which rows are related and dimmed, what the chips show. | Yes, drop it. Decided by the user. |

## Notes per file

A requirement is named by its heading. "Over 500" means that its body is too long today and must be split.

### epic-workflow

- Explain in `## Purpose`: **workflow thread** (also "workflow lead"), **lead** (the task lead of one subtask), **settled** (merged or skipped), and **the thread decides its plan changes** ("Design and plan approval" is "Lead decides" there, and the thread is no subtask lead). Then use these words.
- Over 500: "The workflow board shows each subtask's state", "A lead's question goes to the workflow thread", "A lead thread asks the user nothing", "A card shown again after a launch is sent and recorded once", "Every choice and confirmation of a lead goes to the workflow lead", "A lead's cards reach the user through the workflow lead", "A workflow thread's system prompt says how the agent stands between the user and the leads", "The workflow thread is told when no subtask is left to run", "The workflow agent's instructions say how to finish the epic".
- Plan changes: state these shared rules once, each in its own requirement: who approves a change; a refused, declined or outdated change changes nothing; what the card lists. Then `satisfied`, `drop`, `edges`, `add`, `skip` and `milestones` each get only their own rules. Keep these: only a waiting or failed subtask can be skipped; a skipped one keeps its lead and its dependencies and loses its error; an added one must be a subtask of the same parent; names are kept only when every step keeps the same subtasks.
- Skipped subtasks: put "Skipped" in the board, summary and sidebar requirements, and remove "A skipped subtask shows as skipped, not as done or failed" when each rule in it has a place. Keep its phone scenario as a rule: the phone shows such a row as waiting with the text "Skipped".
- Cards: `sub-thread-cards` owns the general rules of `answer_subtask_question` and `put_subtask_question_to_user`. Here keep only what is special for a subtask lead, and point to `sub-thread-cards` for the rest. Check first that each rule you remove here is in `sub-thread-cards`. If it is not, add it there.
- Instructions to the agent: "The workflow agent's instructions say who decides plan changes", "The workflow thread is told that it can skip a subtask", "A workflow thread's system prompt says how the agent stands between the user and the leads" and "The workflow agent's instructions say how to finish the epic" hold many points. Keep each point. Group them by topic: the agent's place, putting a card to the user, who decides, scope of a subtask, finishing the epic.
- "Workflow subtasks are read-only" names `task-thread-pills`. The open change `worker-pills` adds that spec. Say "no button that leads to the task lead" and remove the name.
- Archive: merge "Finished leads of every outcome are archived with their workers" and "An archived closed subtask stays actionable" only where they repeat each other. Keep: only while idle, never stopped, tried again after a failure, at most once, and not when the lead never reached done.
- "An approved plan's tool result says so": keep `details.workflowApproved`. The lifecycle plugin reads it.
- Keep the two cases of two calls at once: one workflow per thread, and one accepted answer per card.

### merge-queue

- Over 500: "An ejected task rejoins at the back when its pull request is ready again", "The queue survives a restart", "An approved task's row and thread say it is approved for merge and what it does", "The sidebar has one Merge queue section for all projects", "The queue keeps its last 10 merges".
- Explain in `## Purpose`: **lane** (the tasks of one repository and base branch), **head**, **green**, **base tip**, **fixing**, **eject**, and that "check" means a required check.
- "An approved task's row and thread say it is approved for merge and what it does" takes its texts from "design.md, decision 6". That file is in the archive. The spec must hold the texts. Write three requirements for them, one each for a waiting task, a task at the head and a fixing task. Each gives the step text, and the status line after "Approved for merge - ". These are the texts of the app today:

| State | Step text | Status line after "Approved for merge - " |
|---|---|---|
| Waiting, green | Waiting for its turn | `<p> of <n> in queue` |
| Waiting, a check failed | Checks failing: `<names>`, then ` - <d> of <t> done` while some still run | `<p> of <n> in queue, failing: <names>` |
| Waiting, checks run | Checks running - `<d> of <t>` done | `<p> of <n> in queue, checks running, <d> of <t> done` |
| Waiting, no checks known | Waiting for its checks to pass | `<p> of <n> in queue, checks not passing` |
| Waiting, lane paused | as above | `<p> of <n> in queue, lane paused` |
| Head, updating | Updating the branch | updating with base |
| Head, checks | Waiting for CI, then ` - <d> of <t> checks done` when known | waiting for CI, then `, <d> of <t> checks done` when known |
| Head, checks after a re-run | Re-running failed checks | re-running failed checks |
| Head, merging | Merging | merging |
| Fixing CI | Fixing CI | fixing CI |
| Fixing CI, waits to retry | Waiting to retry `<names>` | waiting to retry `<names>` |
| Fixing the update | Fixing the update with base | fixing the update with base |
| Fixing the merge | Fixing the merge | fixing the merge |

- "The sidebar has one Merge queue section for all projects" is the longest body. Split it into: where the row is and when it is open; the summary text; the chips; the lane groups; paused lanes and Resume; "Recently merged".
- The pull request #16 scenario becomes two cases: a failed optional check does not block, and a failed required check blocks.
- Eject rules are in several places. State once what an eject does: the task stays approved, its lead gets one message, and one notice is raised. Then each cause gives only its own rule. Keep which ejects count toward the pause and which do not.
- Keep every limit: 30, 60 and 30 minutes, 3 ejects, 10 merges, fewer than 3 tries, one re-run. Time while the app was closed never counts.
- Keep the saved file rules: an older file loads, and a broken file turns the queue off and is not changed.

### project-runs

- Use example 2.
- Say once that a run without an end at start shows `Stopped (app quit)`. Two requirements say it today.
- Split "Finished runs keep their output and result after a restart": what is kept, and the limits (about 5 MB per log, 50 runs per project, never an active run).
- Split "Run rows show each run's state": where the row is, what it shows, and its actions.

### sub-thread-cards

- Write a real `## Purpose`. Explain **sub-thread** and **entry point** there. Keep the definitions exact: a sub-thread is at any depth under a task lead and is no subtask lead. The entry point is the workflow thread in an epic, else the task lead.
- Over 500: "On Lead decides the entry point's agent answers sub-thread cards", "A sub-thread's choice or confirmation goes to its entry point's agent", "The entry point's agent puts a card to the user in its own words".
- This spec owns the two tools. Use one requirement each for: what goes to the agent; what stays with the user (text prompts); who decides; a self-made answer; what is refused; how the agent puts a card to the user; what the user's pick does; a card that is no longer open.

### child-thread-control

- "A parent can archive any idle direct child", "The running app archives idle children of any outcome", "The archive tool archives a thread with everything under it" and "The archive tool skips targets that are not idle or not under the caller" overlap. Write: what can be archived (any thread under the caller, whatever its last outcome), the whole tree or nothing, what is skipped and why, and the check at the moment of the write. Keep "the user's selection and drafts stay".
- Remove the 50 ms and 200 ms times. They are from a test.
- Driver scenarios ("Driver accepts...", "Driver ignores...", "Driver refuses...") are about code layers. Keep the rule behind each one.

### child-completion-notice

- Write one scenario for each status: completed, failed, stopped, interrupted, incomplete. Keep that a pause does not end a run.
- "The notice text that follows SHALL be the same as before" says nothing on its own. Name what the notice holds: title, thread id, status and final reply.
- Keep the 4000 characters.
- Keep the difference between a report that arrived and one still on its way.

### child-restart-status

- Write a real `## Purpose`.
- "source `worker-reported` or `command`" is a saved format. Say: a saved sign that the child replied or ran a command.

### child-thread-identity

- Small. Keep the flag name. Merge the scenarios for a created and a reopened child.

### silence-watch

- State once: 45 minutes of silence, 2 messages, then one notification. Keep the 10 minutes after a start or a wake.
- "The running app reports and marks silent work" repeats other rules. Keep: the message comes from pi-gui, starts a run in an idle thread, and leaves the draft alone.

### same-project-threads

- Every requirement has a `Why:` line. Remove them all.
- The origin header is in this spec, in `start-thread-tool` and in `child-completion-notice`. This spec owns it: what it holds, who may write it, and that a faked one is refused. The other two say "with the origin header".

### start-thread-tool

- Write a real `## Purpose`.
- See P1 and P2.
- Merge "A started thread whose events reach the app late is reported as started" and "Real delivery failures are still reported" only if the body stays under 500 characters. Else keep two.

### thread-messages

- The steer rule (after the current tool calls, before the next model call) is also in `child-thread-control`. This spec owns it. Remove it there.
- Keep the type `pi-gui.thread-message`.

### base-branch-sync

- Write a real `## Purpose`.
- Remove the git arguments. Keep what they do: no tags, no submodules, no prompt, a 30 second limit, and a tag with the name of the branch changes nothing.
- Give the sentence for each state in the requirement "Each state has one plain sentence". Today only its scenario has them.

### task-pull-requests

- Keep the difference between "unknown" and "none". It is the main rule of this spec.
- Keep the limits: 10 minutes, one refresh a minute by run ends, two at once, 2 seconds.
- "Created pull requests are read from gh pr create output" describes a parser. Say: a real `gh pr create` command, also with a repository option or after another command, and not text that only mentions it.

### worker-model-switch

- See D1.
- Merge the two refusal scenarios by reason: a bad model, a wrong caller or worker, a missing reason, no window to ask in.

### task-workers

- See D1 and D4.
- Remove "Briefed workers keep their rules next to helpers" after you add "also after a helper was started" to "A bad brief is refused before the child exists".
- Remove the scenario "Replaying the 2026-12-06 sequence". It is a past event, and the other scenarios cover it.

## References from outside

Other specs and some tests name these specs or quote their words. Do not edit them. A spec folder name never changes here. Test names may differ from the new scenario names. That is fine, because main specs carry no checks.

## Other work on these specs

Other tasks change specs almost every day. Nobody merges `origin/jk` into this branch during build or review, also when the branch is behind or has a conflict. The merge happens only when the merge queue asks for the update. When a conflict then brings new or changed rules into one of the 16 files, keep the new rule and write it with this method. Never solve such a conflict by taking only one side.

## What was tested

| Question | Result |
|---|---|
| What does the 500 character limit count? | The whole body up to the first scenario, second paragraphs and lists included. Tried with three test specs in OpenSpec 2.3.0. |
| What else does strict validation refuse? | No scenario, no SHALL or MUST, and a `## Purpose` that is a placeholder. |
| Can `## Purpose` be long enough for terms? | Yes. About 1000 characters passed. |
| Do the "After" texts pass? | Yes, all of them, in one test spec with `--strict`. |
| Does a changed name break open pull requests? | Yes. `openspec archive` stops when the main spec has a scenario that the changed block lacks. It works when the block has more scenarios than the main spec. |
| Does D5 happen in the real code? | Yes. `script-discovery.ts` ran on a small test project. `!p/b` was still listed, `q/**` found nothing, and a package with no name was left out. |
| Do the open pull requests fit the specs of today? | 180 does. 257 does not: one requirement name and one scenario are newer on `jk`. |

## Risks

- A rule gets lost. The reviewer compares old and new text rule by rule.
- The text gets shorter but unclear. The reviewer also reads each new file alone.
- Another task changes one of the 16 files meanwhile. The conflict is solved only when the merge queue asks for the update. See `## Other work on these specs`.

## Review bar

There are no scenario checks. This change adds no behaviour, so no test can prove it. The review is the check.

The reviewer did not write the new text. For each of the 16 files the reviewer does this:

1. Get the old text: `git show $(git merge-base origin/jk HEAD):openspec/specs/<name>/spec.md`.
2. Go through each old requirement and each old scenario. List its rules with step 1 of `## Method`.
3. Find each rule in the new text, in any of the 16 files. Mark it **kept**, **merged into** (name the requirement), **removed as test mechanics**, or **lost**.
4. Read the new text alone. Mark each rule that the old text does not have as **new**. New text from the "Answer" columns is allowed.
5. Post the result for each file: the counts, and every rule that is lost, new or changed, with the old words.

These block the pull request:

- A rule is lost, changed or new, and the user did not agree.
- A requirement states more than one behaviour, or a scenario covers more than one case.
- Test mechanics are left in the text.
- One of the 16 files does not pass strict validation, or has a `Verified by` line.
- A file outside `openspec/` changed, or a spec outside the 16 changed.
- A name in `## Names that must stay` changed.

Not covered: whether the old specs matched the app. Known cases are in `## Where a spec and the app disagree`. Word choice alone does not block.
