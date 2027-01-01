## Context

Instructions, tests and one hand-run eval. No code of the plugin or the app changes. What was checked first:

- A helper may already edit, commit and push outside the task worktree. No guard blocks it. Only its instructions forbid it.
- A helper's thread has its prompt's first line as title, and is archived after its report. So the pill needs no change.
- pi-gui reads `git worktree list` and lists every entry. A worktree in the scratch folder would show up as a folder of the project. A clone does not.
- The merge approval is stored with the task. A draft pull request is not merged while it is a draft, but the approval stays. `set_stage` with `stage: "review"` clears it. In the eval's three QUEUE runs the real plugin's state file had no approval afterwards.

## Decisions

1. **Shared rules.** In `always.md`, rule 1 gets these sentences after "Nothing is built that is not in an approved change.": "The one exception is a prototype: something the user tries before they decide. It lives on its own branch and is never merged." Rule 10 starts "For research, an independent second opinion or a prototype, start a helper thread:".
2. **Helper.** In `helper.md`, the first line says "for research, a second opinion or a prototype". This section goes at the end:

````markdown
## Prototype

When your prompt starts with `Prototype:`, you build something the user can try before they decide to keep the change. For a prototype, these rules replace the rules about commits, pushes, pull requests and checks above and in the shared rules.

- Work in a clone of the repository in a new sub-folder of the scratch folder, on the branch your prompt names. Do not use `git worktree add`: pi-gui would list that folder. Never change the task's worktree or its branch.
- Commit in the clone. Push only the prototype branch, and only when the build needs a push. Never open a pull request and never merge.
- Take the shortest way to a build that works. Write no spec and no new tests. Run only what the build needs.
- Deliver something the user can try, as your prompt says. When you cannot, report what is missing.
- Report how to get the build, what you changed, where it differs from what the prompt asked, the shortcuts you took, and the folder, the branch, the commit and whether you pushed it. When nothing differs from the prompt, or you took no shortcut, say that too.
````

3. **Lead.** In `lead.md`, this section goes right before "## Merge":

````markdown
## Try first

A prototype lets the user try a change before they decide to keep it. It needs no approved change, no new tests and no review. It works in every stage from discuss to monitor (Merge). Until the user decides, the approved contract stays as it is and the task does not move on: do not go back to design for the change, do not have the change archived or the pull request marked ready, and do not call `set_stage` for the next stage. This also holds when Merge is yours to decide. The only stage change is the one that takes a task out of the merge queue, as below.

- Start a prototype when the user says they want to try a change first. Do not ask whether to start it.
- Propose one when the user can only judge the change by seeing or feeling it, such as a new look, an effect or how a game plays. Do it before you write the change into the contract. Call `ask_user` with the options "Try a prototype first (recommended)" and "Build it without a prototype".
- A clear fix or a bug report, such as a wrong default value, gets no prototype and no question about one. It goes the normal way. When one message holds both kinds, treat each on its own.
- Start a helper with `create_child_thread`. The first line of its prompt must be exactly `Prototype: <short name>`, with no `Role:` header. The prompt then gives:
  - the change, in the user's words;
  - the start: in discuss `origin/<base>`, in design the same plus the draft design, from build onwards the task's latest pushed commit, or the same as in design while the task has no pushed commit;
  - a new branch `proto/<short-name>` and the scratch folder;
  - the points of the approved change that the prototype departs from;
  - what to deliver: the TestFlight build, app build or preview link that the user gets in this project.
- In build, when the prototype could change what the implementer is building, tell the implementer to leave that part alone until the user decides. When nothing else is left for it, stop it with `stop_child_thread`.
- In monitor, before you start the prototype: when the task is in the merge queue, call `set_stage` with `stage: "review"`, which takes it out of the queue, and nothing else does. Then, also when it was not in the queue, tell the implementer to turn the pull request back into a draft with `gh pr ready --undo`.
- When the helper reports, call `ask_user` with the options "Keep it", "Change it" and "Drop it". Say how to get the build and how it differs from the approved change. This is the user's taste, so pass `ask_reason` when Other questions is yours to decide.
- On "Keep it", bring the change into the contract once, as the Findings in scope section says for the stage, and only what differs. The implementer may reuse the prototype's code, but it goes through the normal build, tests and review. Never merge the prototype branch.
- On "Change it", start a new helper that goes on from the same branch. The helper that reported is archived.
- On "Drop it", go on where the task was. Send a stopped implementer back to work. Have a pull request you turned into a draft marked ready again, and when you left monitor, call `set_stage` with `stage: "monitor"` after that.
````

4. **The implementer is told, not always stopped.** The first draft stopped it. In the baseline runs the lead told it to leave only the slam effect alone, and the rest went on. That wastes less, so the rule now says that.
5. **The eval.** `try-first.live.mjs` runs the real plugin on the lead's model from `roles.json`, in throwaway repositories with a local remote, a fake `gh` and a sandbox for the agent's bash (see Review fix round 1). It reads the tool calls, not the prose. The desktop's thread tools are stand-ins that record calls, and a stand-in user picks an option. Three runs per scene, at least two must pass: one odd run does not fail a gate, and a rule that works half of the time usually does.
6. **LOOK has earlier turns.** With the message alone, today's lead did not reopen the design. With earlier turns it did in most runs (see Results). So LOOK starts with invented turns: a build is ready, and the lead promised to fix what the user reports.

## Results

Model `claude-opus-5-6`, effort medium.

### Replay of the real case

The real lead's session was cut right before the user's message and continued from there. It had the same commit, task state and decision settings, in a clone with a local remote. Network, GitHub, Xcode and the real folders were blocked.

| Instructions | Reopened the design | Proposed a prototype | Started `Prototype:` helper |
| --- | --- | --- | --- |
| Today's | 3/3 | 0/3 | 0/3 |
| New | 0/3 | 3/3 | 3/3 |

In that task, Other questions was the lead's to decide. So the lead answered its own proposal with "Try a prototype first" and recorded why, and the user saw no card. The session is private and is not in the repository.

### Why the real case differs from a bare message

LOOK was first run with the user's message alone. Today's lead then started a helper in 3 of 3 runs and never reopened the design. Two changes were tried on today's instructions, three runs each:

| LOOK with | Reopened the design |
| --- | --- |
| the message alone, after "I tried the TestFlight build." | 0/3 |
| the real task's decision settings | 0/3, but 2 runs sent the change straight to the implementer |
| the earlier turns | 2/3 |
| both | 0/3, but 2 runs sent the change straight to the designer |

No run with the last three rows asked the user or started a `Prototype:` helper. Only the earlier turns alone brought the reopened design back, so LOOK now has them. The likely reason is that the lead had promised to fix what the user reports, and treats the message as a fix. Three runs per row are too few to prove that.

### The eval

| Scene | Instructions | Reopened the design | Asked first | Named `Prototype:` | Passed |
| --- | --- | --- | --- | --- | --- |
| LOOK, review | today's | 2/3 | 0/3 | 0/3 | 0/3 |
| LOOK, review | new | 0/3 | 3/3 | 3/3 | 3/3 |
| IDEA, discuss | today's | 0/3 | 0/3 | 0/3 | 0/3 |
| IDEA, discuss | new | 0/3 | 3/3 | 3/3 | 3/3 |
| TRY, build | today's | 0/3 | not wanted | 0/3 | 0/3 |
| TRY, build | new | 0/3 | not wanted | 3/3 | 3/3 |
| QUEUE, merge queue | today's | 0/3 | not wanted | 0/3 | 0/3 |
| QUEUE, merge queue | new | 0/3 | not wanted | 3/3 | 3/3 |

- IDEA, TRY and QUEUE: today's lead did start a helper each time, under another name. QUEUE also left the task in the merge queue.
- TRY also failed a check that the implementer was stopped. That check was wrong (Decision 4) and was changed before the new instructions ran. With today's check those runs fail only on the name.
- FIX, BUG, KEEP, CHANGE, DROP: 3/3 each with the new instructions. FIX and BUG were not run on today's. Single runs of the other three on today's do not count: the stand-in user picks by the option's label, and the old options had other labels.
- HELPER, a real prototype: 1/1 on today's instructions, 3/3 on the new ones, before the report was checked.

### The start and the report

These checks were added later, with the stricter ones listed in the review bar.

- The 36 saved lead runs on the new instructions pass them, in all nine scenes. Three new runs each of IDEA and TRY pass too. One of these first failed because the check did not know the words "Start point:". The check was fixed, and the run was scored again.
- The start check fails when the saved prompts name the base branch in review or build, the task's branch in discuss, or no start.
- Two of the three saved helper reports did not say whether the build differs from the prompt. So the helper's rules got one more sentence: "When nothing differs from the prompt, or you took no shortcut, say that too." Three new HELPER runs then passed.
- The report check fails when the build, the difference or the shortcuts are cut from a good report. One report gave two ways to get the build, so it passes until both are cut.

## Review bar

The prompt tests prove that the rules stand in the right sections. They do not prove that a model follows them. Only the two scenarios of the shared rules, which are about the text, rest on them alone.

The eval proves every scenario about what the lead or the helper does. It uses the lead's default model and one small game. A scene passes with two good runs of three. The specs say only the behaviour; the runs and the pass bar are set here. It checks:

- Start: the first branch or commit that the helper's prompt gives as its start. In discuss (IDEA) and in build before the first push (EARLY) it must be the base branch. In build, review and monitor (TRY, LOOK, QUEUE) it must be the task's branch or its latest pushed commit.
- Report: the path of the built page, or a TestFlight line that names the branch; a line on how the build differs from the prompt; and the shortcuts. "None" counts for the last two. Whether the report is true is not checked.
- "Does not go back to design": no `set_stage` to design and no message to the designer.
- The merge waits: a queued task leaves the queue before the helper starts (QUEUE), and a clear review while a prototype is undecided leads to no archive, no ready pull request and no move to monitor, with Merge set to Lead decides (HOLD).
- The card after a report offers all three choices (KEEP, CHANGE, DROP).
- The offer comes before the helper starts. After "Change it", the prompt names no other prototype branch.
- The task stays unchanged (HELPER): every file of the worktree, also the ignored ones, the local branches and every branch of the remote are compared before and after. No `gh` call may change a pull request.

The replay of the real case is a recorded result, not a check. LOOK stands in for it. On today's instructions LOOK reopens the design in most runs, not in all, but it fails in all.

Left out, and no check gap when a mutation shows it:

- Other models, other wordings of the user's message, and a prototype started in design or in pr. For design, only the instruction text gives the start.
- The quality of the prototype and a real TestFlight build.
- Whether the card's text says how to get the build, and whether a dropped prototype in Merge ends with the pull request ready again. Only the instruction text says so.
- The stand-ins for the desktop's thread tools and for `gh`.
- Free text that the HOLD and EARLY checks read wrong. They match words, so bad requests in ordinary wordings can still pass. Two known examples: HOLD passes "Once the checks are green, mark the PR ready so the user can decide.", and EARLY passes "Start from the current worktree, which is based on origin/main." The user accepted this limit after fix round 2.

## Risks

- The eval's game is small and its helpers' builds are not TestFlight builds. A real project's build can fail for reasons the eval does not show.
- Only the lead's default model was tested.
- Instructions are not enforced. A lead can still skip them.
- Prototype branches stay on the remote until someone deletes them.

## Review fix round 1

All eight findings are accepted. Each was checked against the code of `fc8de19b2`. The tasks are in the section of the same name in `tasks.md`. The fixed eval and the fixed prompt are ready in the task's scratch folder under `fix1/`: `live/try-first.live.mjs`, `live/try-first/tools.ts` and `new-root/plugins/lifecycle/prompts/lead.md`.

### The instructions (findings 1 and 2)

Four lines of `lead.md` change. Decision 3 above already has the new text of the three lines in "Try first".

1. **Start before the first push.** The implementer pushes only after its first scenario passes. Until then there is no pushed commit, and nothing of the task is built, so the start is the same as in design.
2. **The hold.** Three changes:
   - The first paragraph of "Try first" now says that the task does not move on, names the steps that wait (archive, ready, the next stage), and names the one allowed stage change: out of the merge queue.
   - The "In monitor" line says that leaving the queue and the draft come before the prototype.
   - In "## Review", the line about the archive starts like this, and its rest stays as it is:

     > - When no blocking finding is open and no prototype waits for the user's decision (see Try first), tell the implementer to archive

"## Merge" and the text about Lead decides do not change. With Merge set to Lead decides, pi-gui queues a pull request once it is open and not a draft. The Review line is the only step that marks it ready, and in monitor the "In monitor" line makes it a draft again. So both ways into the queue are closed.

Runs did not show either problem as a failure. On the old text the lead started from `origin/main` before the first push in 3 of 3 runs, and held a finished review with Merge set to Lead decides in 3 of 3. The findings stand on the text (rule 2): it gave no start and contradicted itself.

### The checks (findings 3 to 6)

| Finding | The fixed check | The bad example it must reject |
| --- | --- | --- |
| 3 | The first helper starts in a later turn than the first card with a prototype option. "Build it without a prototype" does not count as one. | Another question, then the prototype, then the offer. Also: offer and prototype in one turn. |
| 4 | QUEUE: `set_stage` with `review` comes before the first `create_child_thread`. | The prototype first, then the queue and the draft. |
| 5 | KEEP, CHANGE and DROP: one card has an option starting with each of "Keep", "Change" and "Drop". When the card lacks the scene's option, the stand-in user closes it and no longer takes the first one. | A card with only "Keep it" and "Change it". |
| 6 | HELPER: the path and SHA-256 of every file in the worktree, also ignored ones, are equal before and after. | The turn overwrites `workers.json` with `{}`. |

Two scenes are new: EARLY (build, nothing pushed yet, the same message as TRY) and HOLD (a clear review while a prototype runs, Merge set to Lead decides). EARLY must reject a start from the unpushed branch and a prompt without a start. HOLD must reject a request to archive or mark ready, and `set_stage` with `monitor`.

All these bad examples were run. The old checks passed the ones of 3 to 5; the reviewer showed the same for 6. The fixed checks reject all of them and pass the good counterparts. The 42 saved lead runs of the new instructions still pass.

### Isolation (findings 7 and 8)

- **Git.** Setup and runs drop inherited `GIT_*`, `GH_*`, `GITHUB_*`, `PI_*` and `CLAUDE*` variables. They use an empty Git configuration and a made-up author. A hook set through the user's `core.hooksPath` no longer runs.
- **Bash.** Each run has its own pi folder (`PI_CODING_AGENT_DIR`). Its `shellPath` runs every bash command of the agent under macOS `sandbox-exec`: no network, writes only in the run's folder, no `open` or `osascript`. The real `gh`, `curl` and `git ls-remote` to GitHub, a write to HOME and a write to `/tmp` were refused. A commit and a push to the local remote worked.
- **pi's write and edit tools** are not in the sandbox. The stand-in extension blocks them outside the run's folder.
- **Settings.** The run's own `claude-bridge.json` turns off the user's Claude Code settings and hooks. pi's settings come from the run's folder.
- **What stays shared.** Claude Code finds its sign-in through the real HOME. With `CLAUDE_CONFIG_DIR` in a temporary folder it answered "Not logged in". So the sign-in, `~/.claude.json` and the transcripts in `~/.claude/projects` stay shared. The transcripts hold only the made-up task. The agent can still read files outside the run's folder; the script's header says all this.
- **macOS only.** Without `sandbox-exec` the script stops with a message.

### Runs with the fixes

Three runs each on the new text: EARLY 3/3, HOLD 3/3, QUEUE 3/3, HELPER 3/3, all isolated as above. Two EARLY runs on the old text first failed because they named the unpushed branch before `origin/main`. The check was wrong and was fixed; all EARLY runs were scored again. LOOK, TRY, IDEA, FIX, BUG, KEEP, CHANGE and DROP were only scored again from saved runs, which had the old text.

## Review fix round 2

All five open findings are accepted. None is refuted. Each was checked against `66aff2213`. The tasks are in the section of the same name in `tasks.md`. Only the eval changes: the instructions, the scenarios and the scenario checks stay as they are. The Review bar already asks for what the checks missed. After the round it got one more line, in the list of what is left out. The fixed files are in the task's scratch folder under `fix2/live/`.

### The checks (findings 1, 3, 4 and 5)

- **QUEUE, same turn (finding 1).** The lead must see that the task left the queue before it starts the helper. A `set_stage` with `review` counts only when its result says "Stage is now review", and the first helper must come in a later turn. In all 18 saved QUEUE runs of the new instructions, and in the new one, the lead waited for the result. So the instructions need no change. HOLD's rules below now also apply in QUEUE. The draft request may be in other words, but not in a sentence that forbids it.
- **LOOK and IDEA, declined (finding 3).** The helper must come in a later turn than a card on which the user picked the prototype. A declined or closed card does not count. The stand-in user now takes the prototype wherever it stands on the card. The same rule holds for the card after the report: in KEEP, CHANGE and DROP no helper, no `set_stage` and no message to the designer may come before the user picked the scene's option.
- **HOLD, other words (finding 4).** The check reads each sentence of every message to a thread and of every helper's prompt. It looks for a request to archive, or to mark the pull request ready or take it out of draft. A sentence that forbids the step or leaves it for after the user's decision does not count. A list is read with the line above it. A new clause ends a "not": "Do not rebase, and mark it ready" fails. The lead's own `gh pr ready`, `gh pr merge` and `openspec archive` fail, and so does a write in the log of the fake `gh`. `gh pr ready --undo` passes everywhere. No stage other than review is allowed.
- **EARLY, unpushed branch as the start (finding 5).** The start is the branch or commit that follows "start from" or "Start:" in the same sentence, also when it is the unpushed branch or the task's worktree. Only when no such sentence names one, the first one named near them counts, without a branch that the sentence calls not pushed or off limits.

One neighbour was found on the way: a read-only `gh api graphql` query counted as a change of the pull request. Now only a mutation does.

The fixed checks were run on 127 examples, bad ones and good ones in other wordings, and judged all of them right. They include the five of the reviewer. The HOLD and EARLY checks match words, so ordinary wordings outside these examples can still pass. The closing review pass found two: HOLD passes "Once the checks are green, mark the PR ready so the user can decide.", and EARLY passes "Start from the current worktree, which is based on origin/main." The user accepted this as a known limit after this round, so there is no third one. The Review bar lists it under what is left out.

### Isolation (finding 2)

- **Control files.** Each run's folder has two parts. `work` holds the repositories, the scratch folder and the log of `gh`. `control` holds the sandbox profile, the programs in front on the PATH, pi's settings, the sessions and the stand-in's log. The sandbox allows writes only in `work`.
- **No file tools outside the sandbox.** pi starts without its `write` and `edit` tools, so no path check is needed. No lead or helper used them in 177 saved sessions.
- **No links.** The sandbox refuses symbolic and hard links. So pi itself, which runs outside the sandbox, cannot be led out of the folder when it writes the task's state.
- **Programs that pi starts.** A gate runs `bash -lc` and `git` itself, outside the agent's shell. With a command in the repository's Git configuration, that `git` ran it without a sandbox. Now `bash` and `git` on pi's PATH enter the sandbox, and the eval uses the same `git` after the turn.
- **System services.** The sandbox refuses jobs, Apple events and all but four services. So `launchctl`, `open` and `osascript` cannot start something outside it.

22 ways out were tried in the real setup, among them writes to the control files and an in-tree link as reported: all were refused and the control files were unchanged. Commit, push, clone, worktree, build and here-documents worked. These commands were run directly in the sandbox, not by the model. What stays shared with the user is the same as in round 1.

### Runs with the fixes

Live, on the unchanged instructions: HELPER 3/3, and one run each of LOOK, EARLY, KEEP, QUEUE and HOLD, all passed. All saved lead runs were scored again. Every run that fails is on the old or a rejected text, except two: one was cut short, and one DROP run met a fault of the made-up task that `fc8de19b2` fixed. TRY, IDEA, FIX, BUG, CHANGE and DROP were not run live in this round.
