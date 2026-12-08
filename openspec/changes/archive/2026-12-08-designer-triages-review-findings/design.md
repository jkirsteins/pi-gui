## Context

The reviewer writes findings to `.pi/task/review-log.md`. Today the lead sends BLOCKING findings to the implementer. The reviewer's second pass marks fixed findings `[x]`. There are at most 2 fix rounds.

The implementer runs on `claude-sonnet-5-5` at medium effort. The designer and the lead run on `claude-opus-5-5` at high effort. The lead edits no files.

The prompt wording draws on these ideas. The prompts name none of them and stay self-contained.

- Aider's architect/editor mode. A strong model describes the fix. A cheaper model makes the edits.
- Check each review finding against the real code before acting. Push back with technical reasons. Do not add what nobody uses. Do not agree just to please.
- Write a plan for an engineer who has never seen the code. Decide the files, names, signatures and tests yourself.

## Goals / Non-Goals

**Goals**

- A strong model checks every blocking finding before the code changes.
- The implementer gets a plan with no open choices.
- No refuted finding is dropped silently.
- Approved specs never change without a new approval.

**Non-Goals**

- New roles, or model and effort changes.
- PR gate failures in build and CI failures. They still go to the implementer.
- What counts as BLOCKING or NOTE.

## Verified facts

1. **The review gate needs no change.** `reviewClear` in `plugins/lifecycle/src/gates.ts` counts a line as open only when it is unchecked (`[ ]`) and labelled BLOCKING. Spike: I ran the real `reviewClear` on a log with two lines, `- [x] BLOCKING: ... -- Withdrawn: ...` and `- [x] BLOCKING: ... -- Closed by the user: ...`. It returned `ok: true`. Then I added `- [ ] BLOCKING: ... -- Kept: ...`. It returned `ok: false` and quoted that line.
2. **The designer can already write a fix plan in review.** In `editAllowed` (`plugins/lifecycle/src/guard.ts`), the designer branch returns before any stage check. The hook in `plugins/lifecycle/extensions/lifecycle.ts` passes the task kind at every stage. So the designer can edit `openspec/` and, in a Plan task, the plan file at every stage.
3. **Nothing checks the approved specs after the PR gate.** At the design -> build approval, `set_stage` stores a hash of the change's delta spec files as `approvedSpec`. Only `buildToPr` compares it. `reviewEntry` and `monitorEntry` do not. By monitor, the change is archived. So a scenario edited in review would get no new approval, and no gate would run its new check.
4. **Going back is free.** `transitionError` in `plugins/lifecycle/src/stages.ts` allows any move backwards. `set_stage` clears `approvedSpec` when the target is discuss or design. The review log is in `.pi/task/` and survives the move.
5. **Archive accepts extra open tasks.** Spike with OpenSpec 2.3.0: a `tasks.md` with `## Review fix round 1` and an unchecked task passed `openspec validate --strict`. `openspec archive -y` printed a warning about the incomplete task and archived with exit 0.
6. **A replaced designer is existing behaviour.** The designer is a tracked worker (`WorkerRole` in `plugins/lifecycle/src/workers.ts`). A send that fails with `Unknown thread` clears it. The lead's Build section already says the lead may then start a new worker.
7. **A MODIFIED requirement must keep its scenarios.** Spike: a MODIFIED block that left out 2 existing scenarios failed `openspec validate --strict` with "omits scenario(s) the current spec still has". So the edit-guard delta copies its 4 existing scenarios unchanged.
8. **The planned text passes the planned tests.** Spike in a scratch copy of `plugins/lifecycle`: I applied the prompt text from Decision 5 and wrote the 7 prompt tests from `tasks.md`. All 7 passed, including the widened writing rules test, and the 40 existing tests in `prompts.test.ts` still passed. I applied the guard rule from Decision 3 and wrote the guard test from `tasks.md`. It passed with the 11 existing guard tests. On today's `guard.ts`, the new test failed.

## Decisions

### 1. The fix plan lives in the change, not in a message

In a Spec task, the designer adds `## Review fix round <N>` at the end of the change's `tasks.md`. In a Plan task, it adds the same section at the end of the plan file. Each accepted finding gets one checkbox task. Each refuted finding gets one line with its reason. The designer does not change earlier sections.

Why: the designer may already edit these files. The plan survives context compaction. In a Spec task, it is committed and archived with the change. The lead's messages are short pointers, so the lead cannot drop or soften parts of the plan.

Rejected: the plan only in the designer's message to the lead. The lead would have to retype it for the implementer.

### 2. Refuted findings go to the reviewer first, then to the user

The reviewer's second pass reads the designer's reasons. If they hold, the reviewer marks the line `[x]` and appends ` -- Withdrawn: <why>`. If not, it leaves `[ ]` and appends ` -- Kept: <why>`. A kept finding goes to the user. If the user wants it fixed, it goes to the designer like an accepted finding. If the user closes it, the lead sends the user's words to the reviewer. The reviewer marks the line `[x]` and appends ` -- Closed by the user: <reason>`. The reviewer owns the review log. The lead edits no files.

### 3. Approved delta specs are frozen for the designer from build onwards

Add an exported function `isChangeSpec(rel: string): boolean` to `plugins/lifecycle/src/guard.ts`. It splits `rel` on the path separator. It returns true when there are at least 5 parts, part 0 is `openspec`, part 1 is `changes` and part 3 is `specs`. An archived change (`openspec/changes/archive/<dated>/specs/...`) does not match, because its part 3 is not `specs`.

In `editAllowed`, the designer branch refuses the edit when the stage is not discuss or design and `isChangeSpec(rel)` is true. `tasks.md`, `design.md`, `proposal.md` and the plan file stay editable.

The rule starts at build, not at review. Nothing should change approved specs in build either. The PR gate already refuses changed specs there.

The refusal reason in `plugins/lifecycle/extensions/lifecycle.ts` for this case is exactly:
`The user approved this change's specs, so from build onwards they change only back in design. Report the spec change to the lead: it calls set_stage with stage "design" and sends the work back to you.`
No scenario checks this text. The user cut the thread-level test.

A Plan task has no hash and only one plan file. There, only the prompts hold the rule: the designer adds the fix round and changes nothing above it.

### 4. A fix that changes the contract goes back through design

The designer does not edit the specs in review. It reports the scenario that must change and the new wording. The lead calls `set_stage` with `stage: "design"`, and the designer changes the contract. The user approves it at `set_stage` with `stage: "build"`. The implementer makes the fix. The lead calls `set_stage` with `stage: "pr"`, which reruns every check, and then `stage: "review"`. Then the reviewer does its second pass. This all stays in the same fix round.

### 5. Exact prompt text

The implementer uses this text as written. The tests check phrases from it.

**`plugins/lifecycle/prompts/lead.md`, Review section.** Remove the bullet that starts "Blocking findings go to the implementer." and the bullet that starts "At most 2 fix rounds." Put these bullets in their place, between the bullet "A finding is blocking only if ..." and the bullet "When no blocking finding is open ...":

```
- Blocking findings go to the designer first, never straight to the implementer. Send every BLOCKING line word for word, with the fix round number, to the existing designer thread with `send_message_to_thread`. The designer checks each finding and writes a fix plan in a `## Review fix round <N>` section. If the designer was archived, start a new one. Its brief names the change folder (or the plan file), the review log, the BLOCKING lines and the fix round number.
- Send the implementer the findings the designer accepted, and point it at the `Review fix round <N>` section. Add no design choices of your own. If the designer accepted no finding, skip the implementer.
- If the designer reports that a fix changes what a scenario says (in a Plan task, what the approved plan does), the approved contract must change. Call `set_stage` with `stage: "design"` and tell the designer to change the contract. When the user approves it with `set_stage` with `stage: "build"`, send the implementer the fix. Then call `set_stage` with `stage: "pr"` and then `stage: "review"` before the second pass. This stays the same fix round.
- Then ask the same reviewer thread for a second pass. It confirms each fixed finding is closed and marks it `[x]`. It looks only at the lines the fix touched and may not raise findings elsewhere. Give it the designer's reasons for every refuted finding. The reviewer withdraws each refuted finding or keeps it open.
- A finding the reviewer keeps after the designer refuted it goes to the user. Give the user the finding, the designer's reasons and the reviewer's answer. You do not decide it. If the user wants it fixed, it goes to the designer like an accepted finding. If the user closes it, send the user's words to the reviewer, which marks it closed. Never drop a finding silently.
- At most 2 fix rounds, and each round goes through the designer. After that, stop and give the user the remaining list. Never lower the bar to finish.
```

**`plugins/lifecycle/prompts/designer.md`, writing rules.** Insert these two bullets right after the bullet that starts "In a Spec task, every scenario gets its check":

```
- Write the minimum viable contract. Use the fewest requirements and scenarios that cover the change: one scenario per behaviour, not one per sentence of a prompt. Merge scenarios that check the same behaviour. Add no scenario for behaviour that already exists and is already covered, or for a guard nobody asked for. Give each behaviour one test, not a unit test plus a thread-level test of the same rule.
- Write everything you produce in simplified technical English: the proposal, the design, the tasks, the specs and their scenarios, and in a Plan task the plan file. Use short sentences, common words, one idea per sentence and the active voice. Never use em dashes, and use only characters you can type on a standard keyboard.
```

**`plugins/lifecycle/prompts/designer.md`, new section.** Add at the end of the file:

```

## Review findings

In the review stage, the lead sends you the reviewer's BLOCKING findings before anyone changes code. The implementer runs on a cheaper model and does exactly what you write. You decide the fix; the implementer makes the edits.

- Treat each finding as a claim to check, not an order. Read the code it names. Reproduce it when you can, with a failing test, a command, or a spike outside the worktree. Do not agree without checking. Do not dismiss a finding you have not checked.
- Refute a finding only with evidence: the file and line, the command you ran and its result, or the scenario or repository rule that settles it.
- For each finding you accept, first look for a simpler design that removes the problem instead of patching it. Check that a fix is needed at all. Remove code nobody uses instead of hardening it.
- Write a decision-complete fix plan for each accepted finding. Write it for an engineer who has never seen the code. Name the files and functions to change, the approach, the names and signatures, and the test that proves the fix: its file, its name, and why it fails before the fix. Leave no choice open: no "decide whether", no "either ... or", no "if needed".
- Write the plans in a section `## Review fix round <N>` at the end of the change's `tasks.md` (in a Plan task, at the end of the plan file). Add one checkbox task per accepted finding, then one line per refuted finding with its reason. Do not change earlier sections.
- If a fix changes what a scenario says (in a Plan task, what the approved plan does), do not edit the specs. The user approved them, and from build onwards the edit guard refuses the edit. Report the scenario and its new wording. The lead takes the task back to design and asks you to change the contract. Give every new or changed scenario a "Verified by" line.
- Report to the lead with `send_message_to_thread`. Give each finding in one line, accepted or refuted, with the reason. Name the section to point the implementer at, and any scenario that must change. Then stop.
```

**`plugins/lifecycle/prompts/reviewer.md`.** Keep the paragraph that starts "Second pass, only when the lead asks:". Add these bullets right after it, before the paragraph that starts "After each pass":

```

- For a finding the designer refuted, check the designer's reasons against the code. Run your reproduction again if you had one. If the reasons hold, withdraw the finding: mark it `[x]` and append ` -- Withdrawn: <why the reasons hold>`. If they do not hold, keep it: leave it `[ ]` and append ` -- Kept: <why, with evidence>`. Withdraw only when the reasons show the finding was wrong, never to finish sooner.
- When the lead passes on the user's decision to close a finding you kept, mark it `[x]` and append ` -- Closed by the user: <their reason>`.
```

**`plugins/lifecycle/prompts/implementer.md`.** Insert this bullet right after the bullet that starts "In a Plan task, follow the plan":

```
- Review fixes follow the designer's plan in the `Review fix round <N>` section your brief names. Fix one finding at a time, and write its test first. Do not choose another approach. If the plan does not work, report the problem to the lead. Tick each task of the section when its fix is pushed. In a Spec task, commit `tasks.md` with the fix.
```

## Risks / Trade-offs

- Each fix round costs one more Opus turn. The user asked for this. Rounds stay capped at 2.
- A scenario change in review costs a trip through design, build and pr. This is rare. It is the only way the user approves the change again and the new check runs.
- The reviewer records a user decision that it gets from the lead. The lead quotes the user's words. The reviewer only records them.
- In a Plan task, only the prompts keep the approved parts of the plan unchanged. The plan has no hash. Adding one is out of scope.
