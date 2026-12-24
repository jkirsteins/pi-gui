## Context

The lifecycle plugin shows the merge card from its `agent_settled` handler in `plugins/lifecycle/extensions/lifecycle.ts`. Today the handler does this when a lead's turn settles in monitor and `refreshMergeReady` says the pull request is ready:

- A workflow lead (`workflowLead()`) gets one automatic `merge-approved` message per ready episode. `state.autoMergeSent` holds the number it was sent for. The handler clears `autoMergeSent` whenever the pull request is not ready.
- Every other lead with a UI gets `offerMerge`, even when `state.mergeApproval.pr` already equals the number.

`isMergeReady` in `plugins/lifecycle/src/merge-ready.ts` checks `state`, `isDraft`, `mergeable` and the checks. It does not look at `mergeStateStatus`, and `refreshMergeReady` does not ask `gh` for it.

Observed in PR #235: the user picked Merge. GitHub refused the merge because the branch had to be up to date with `jk`. The lead had the babysitter merge `jk` in. On the next settle the card showed again.

## Goals / Non-Goals

**Goals:** the confirmed understanding: one answer per pull request, a behind branch is not ready, the lead fixes blockers and merges without asking again, and "Not yet" still withdraws the approval.

**Non-Goals:**

- The first card's look, title and options.
- The Done card rules. The approval already approves Done for that pull request.
- Epic workflow behaviour. It only shares the new readiness rule.
- The sidebar quick answers.
- Other `mergeStateStatus` values than `BEHIND` (see Decision 1).
- A plugin-side way to withdraw an approval from a typed message (see Decision 4).

## Decisions

### 1. `BEHIND` is not ready; other `mergeStateStatus` values are left alone

- `refreshMergeReady` asks for `number,state,isDraft,mergeable,mergeStateStatus,statusCheckRollup`.
- `isMergeReady` returns false when `mergeStateStatus === "BEHIND"`. A missing `mergeStateStatus` changes nothing, so older JSON still works.
- Why only `BEHIND`:
  - `DIRTY` means conflicts. `mergeable` is then `CONFLICTING`, which is already not ready.
  - `UNKNOWN` comes with `mergeable: UNKNOWN` (spike 1), which is already not ready.
  - `UNSTABLE` means a check that is not required failed. The check rule already says not ready.
  - `BLOCKED` covers branch protection, for example a required review. An admin can still merge, and the repository may not use such rules. Excluding it could hide a pull request the user can merge. It cannot cause a loop: the automatic message goes once per ready episode (Decision 2), so a refused merge does not bring a new message or card.
  - `CLEAN` and `HAS_HOOKS` are mergeable.
- This rule is shared, so a workflow lead also gets no automatic message for a behind branch.

### 2. An approved pull request gets an automatic message, not a card

New order in the `agent_settled` handler after the readiness check, when `ready`, `number` is set and no new run started:

1. Workflow lead: unchanged.
2. Else, when `latest.mergeApproval?.pr === number`: if `latest.autoMergeSent !== number`, write `autoMergeSent: number` and send one message. Otherwise send nothing. No card in either case. This branch does not need a UI.
3. Else, with a UI and no open card: `offerMerge`, as today.

The message:

- `customType: "merge-approved"`, `display: true`, sent with `{ triggerTurn: true }`.
- Content: `The user approved merging PR #<number> on the merge card, and it is ready again. Merge it now with the Merge section's steps. If the user told you in this thread after that approval to wait or not to merge, do not merge; tell the user the pull request is ready.`
- It does not touch `mergeApproval`, so the archive choice stays.

The existing code that clears `autoMergeSent` when the pull request is not ready now applies to every lead. So each time the pull request goes from not ready to ready, one message goes out.

### 3. The card's Merge answer also marks this ready episode as sent

When the user picks "Merge and archive" or "Merge, keep open", the handler writes `mergeApproval: { pr, archive }` and `autoMergeSent: pr` together. The card already sends its own `merge-approved` message. Without `autoMergeSent`, the settle right after the lead's merge turn would send a second message while the pull request still looks ready.

"Not yet" removes `mergeApproval`, as today. It leaves `autoMergeSent` alone: without an approval the value is not read, and a later Merge answer sets it again.

### 4. A typed "stop" is handled by the lead, not by the plugin

The plugin cannot tell from a typed message whether the user wants to stop. Clearing the approval on every typed message would bring the card back after messages like "why is it not merged yet?". That is the problem this change fixes. So:

- The plugin keeps the approval when the user types.
- The automatic message tells the lead not to merge if the user said to wait after the approval (Decision 2).
- The lead's Merge instructions say the same. The user can type "merge" later, which already counts.
- "Not yet" on the card is still the plugin-side withdrawal. The card shows only while no approval for that number is recorded.

### 5. Lead instructions

The Merge section of `plugins/lifecycle/prompts/lead.md` changes:

- Add: a merge approval (the merge card, a `merge-approved` message, or the user typing "merge") stands until the pull request is merged. Never ask the user again, in prose or otherwise.
- Step 2 changes: if the check shows the pull request behind its base (`mergeStateStatus` `BEHIND`), with conflicts, or with a failing or running check, do not merge yet. Send the PR Babysitter to merge the base branch in and fix it (a behaviour fix goes to the implementer). Wait for its report and for CI, then merge. pi-gui also sends a `merge-approved` message when the pull request is ready again.
- Add: if the user told you to wait or not to merge after the approval, do not merge until they say so again.
- Keep: merge only when the user says so, do not ask in prose whether to merge, typing "merge" still counts, no rebase and no force-push.

## Spikes

1. `gh pr list --state open --json number,mergeable,mergeStateStatus,baseRefName` in this repository (2026-12-24). PR #230 printed `"mergeable":"MERGEABLE","mergeStateStatus":"BEHIND"`. This is the case that today counts as ready and that GitHub refuses. PR #233 printed `MERGEABLE` and `CLEAN`. Several pull requests printed `UNKNOWN` for both fields. So `mergeStateStatus` is a valid `gh` field, and `UNKNOWN` comes with `mergeable` `UNKNOWN`.
2. `gh pr view 235 --json number,state,mergeable,mergeStateStatus` printed `MERGED` with `UNKNOWN` for both fields. A merged pull request is already not ready by its state.

## Risks / Trade-offs

- A user who types "wait" after approving relies on the lead to obey. The plugin keeps sending one message per ready episode. Mitigation: the message and the instructions both say to respect a later "wait".
- A pull request that is `BLOCKED` by branch protection still counts as ready. A refused merge gets one message per ready episode, not a loop.

## Review bar

The scenario checks prove:

- The readiness rule for `mergeStateStatus` `BEHIND` and for a missing value, and that `gh` is asked for `mergeStateStatus`.
- In the real extension with a fake `pi` and a fake `gh`: after a Merge answer for PR #21 no second card; no message while the same ready episode lasts; nothing and the name "[Merge] ship it" while the branch is behind; exactly one automatic `merge-approved` message when it is ready again, with the archive choice kept; nothing after the session is reopened.
- "Not yet" removes the approval, and the card comes back on a later settle.
- The lead's Merge instructions contain the standing-approval and fix-then-merge rules.

They leave out (accepted risks):

- Whether the lead model really fixes blockers and merges instead of asking. Only the instruction text is checked.
- GitHub's real `mergeStateStatus` values over time. Spike 1 covers one real run.
- The automatic message in the real desktop app. The existing app scenario covers the first card only.
