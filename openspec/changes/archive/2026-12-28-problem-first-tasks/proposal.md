## Why

A task to replace an app icon took 80 minutes from the user's pick to the merge queue, with a pull request of 79 files. The icon was ready before that. The causes:

- The scope came from a brief that another agent wrote, not from the user. The lead treated all of it as requirements.
- A Spec task needs an automated check for every requirement. An icon is judged by eye, so checks were invented, and the review then blocked on those checks.
- A side remark of the user ("keep all concepts in the codebase") became two requirements with tests.
- The lead answered its own questions about what the user wants, because "Other questions" was on "Lead decides". The user first saw the result on the summary card and rejected it.

The user approved four changes. No backlog task is linked; the user asked for this change directly.

## What Changes

- **One row for intent.** The decision type `understanding` is now labelled "Intent and scope". A question a task lead asks with `ask_user` in the discuss stage has this type, not `question`. So the questions that shape the summary and the summary card follow one setting. The id stays `understanding`.
  - A subtask lead's question in discuss carries the type to the workflow thread, whose setting decides who answers.
  - A question in a later stage, and every question of a thread that runs a workflow, stays under "Other questions". A finding outside the task stays under "Backlog and out-of-scope findings".
  - **BREAKING** for a user who set only "Other questions" to "Lead decides": a lead's questions in discuss now show as cards again, until "Intent and scope" is also set to "Lead decides".
- **A ticket gives the problem, not the solution.** The lead is bound by the problem and by the user's own quoted words. The solution, the acceptance criteria and the scope of a backlog task, of an epic's subtask or of another thread's brief are a proposal that the lead challenges once at the start. The slices of a confirmed epic are not reopened. The designer's binding scope is the confirmed understanding and the user's words, no longer the backlog task's acceptance criteria. The workflow agent judges a cheaper way against the subtask's problem. `start_thread` asks for the problem and the user's words.
- **A task judged by eye is a Plan.** A task whose result is an asset, a text or a config value runs as a Plan. The lead shows the user the result itself. No script or test checks the result.
- **A side remark is not a contract.** It is done the cheapest way and gets no requirement, scenario or check unless the user asks to protect it.

Not changing: the ten decision types and their ids; the saved settings; the phone protocol; the review rules; which cards reach an entry point; the summary card.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lead-decisions`: the label and subtitle of `understanding`; the type of a question asked in discuss.
- `role-instructions`: the lead's, the designer's and the backlog instructions for tickets, tasks judged by eye and side remarks.
- `epic-workflow`: the workflow agent's instructions on acceptance criteria; a lead's question in discuss reaches the workflow lead through "Intent and scope".

## Impact

- `plugins/lifecycle`: `src/decisions.ts`, `extensions/lifecycle.ts` (`ask_user`), the prompts `lead.md`, `designer.md`, `backlog.md`, `lead-backlog.md`.
- `apps/desktop`: `contracts/lead-decisions.ts` (label, subtitle), `electron/workflows/workflow-agent-prompt.ts`, `electron/orchestration/orchestration-runtime.ts` (`start_thread`).
- The phone shows the new label, because the desktop sends the labels.
