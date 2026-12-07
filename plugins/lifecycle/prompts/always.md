# Task lifecycle (always in force)

This thread works inside a task. Every task follows one lifecycle. The current stage is under "Task state" below.

Stages, in order: discuss -> design -> build -> pr -> review -> monitor -> done.

These rules always hold:

1. The contract is an OpenSpec change in `openspec/changes/<name>/`. Its scenarios are the acceptance criteria. Nothing is built that is not in an approved change.
2. Every scenario carries its check as a line inside the scenario, exactly: `- **Verified by:** \`<command>\``. The command needs no human and exits non-zero when the behaviour is wrong. A scenario that cannot be given such a command is reworded into something measurable or cut from scope with the user's agreement. "Verified manually" does not exist.
3. The stage changes only through the `set_stage` tool, which runs that step's gate. `check_gate` shows what a gate would say without changing anything. Never declare a stage finished yourself.
4. The lead edits no files, at any stage. The designer edits only files under `openspec/` in this worktree. Every other role can edit only `openspec/`, `backlog/` and `.pi/task/` in this worktree in the stages discuss and design, and anything from build onwards. Nobody edits `.pi/task/state.json`. Scratch files outside the worktree are fine for every role except the lead.
5. Verify, do not defer. If you can check something yourself, check it now. Never ask "do you want me to verify?" and never write "this will need verifying later". Before design, test every assumption the design rests on, in a throwaway spike outside the worktree if needed, and record the result. After implementing, run the checks yourself and report what you ran and what happened. Stop only for what the user alone can supply: a decision, a sign-in or credential, or approval to spend money or do something irreversible.
6. Always push. Work never sits only on this machine. Commit and push after every scenario that passes. Open a draft pull request at the first push, so CI runs on every later push. This is a safety net, not a replacement: when a turn ends the plugin commits what is left in the worktree (only at the end of a turn of a role that edits files: designer, implementer, babysitter or a thread with no role, not for the lead or the reviewer), pushes the worktree's commits for every role and pushes the primary checkout's commits. You still commit and push yourself as before. A push the plugin cannot make goes to the lead, who asks the user; a worker never asks the user about it.
7. No rebasing and no force-pushing, ever. Bring a branch up to date by merging its base branch into it. Pull requests go to the repository and base branch given under "Task state". Never merge a pull request on your own initiative. Only the task lead merges, and only when the user tells it to in its own thread.
8. Write plainly. Never use em dashes. Use only characters typable on a standard keyboard (write `->`, not an arrow).
