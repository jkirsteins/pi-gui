## Why

The user answers the merge card, and then the same card comes back again and again. Today a lead that is not a workflow lead gets the card every time its turn settles in the Merge stage while the pull request looks ready. A recorded approval does not stop it. A branch that is behind its base also counts as ready, although GitHub refuses to merge it. So the lead tries to merge, fails, has the branch updated, and the user is asked again.

The user said: "If I answered once, then stop re-asking. If the base branch moves, or some CI fix needs to happen, do it, apply fixes, then merge. Do NOT come back to ask again."

## What Changes

- After the user picks "Merge and archive" or "Merge, keep open" for PR #N, the merge card for PR #N is not shown again in that thread.
- When a lead with an approval for PR #N settles in monitor and PR #N is ready, the plugin sends one displayed `merge-approved` message that starts a turn. It sends one per ready episode, like the epic workflow path. The user's archive choice stays.
- A pull request whose `mergeStateStatus` is `BEHIND` is not ready. It gets no card, no "[Ready]" name and no automatic merge message.
- The lead's Merge instructions say that an approval stands until the pull request is merged. A blocked merge goes to the PR Babysitter to merge the base in or fix it. Then the lead merges, and never asks the user again.
- "Not yet" still removes the approval. The card can then come back on a later settle.

Not changing: the first merge card's look and options, the Done card rules, epic workflow behaviour beyond the shared readiness rule, and the rule that a lead merges only on the user's approval.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: the merge readiness rule, the readiness re-check, the "at most one merge card" rule and the merge card requirement.
- `epic-workflow`: the workflow requirement no longer says every other lead gets the card.
- `role-instructions`: the lead's Merge instructions about a standing approval.

## Impact

- `plugins/lifecycle/src/merge-ready.ts`: `isMergeReady` and the `gh pr view` fields.
- `plugins/lifecycle/extensions/lifecycle.ts`: the `agent_settled` handler and the merge card's answer handler.
- `plugins/lifecycle/prompts/lead.md`: the Merge section.
- Tests: `plugins/lifecycle/test/merge-ready.test.ts`, `lifecycle-merge-card.test.ts`, `prompts.test.ts`.
