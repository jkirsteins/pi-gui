## Context

`settleMonitor` in `plugins/lifecycle/extensions/lifecycle.ts` branches on `workflowLead()` and joins the merge queue with no card. All other parts of the question channel already handle a merge card: the route in `crates/pi-client-core/src/thread_cards.rs` sends any choice of a subtask lead to the workflow thread, and `app-store-workflows.ts` enforces the setting.

## Decisions

1. **Remove the branch, add no other.** `settleMonitor` always calls `decider(ctx)`. For a subtask lead it returns `decides: false`, so the code falls through to `offerMerge`.
2. **The answer carries `byAgent?: true`.** The plugin must know who approved, because a user's approval covers Done and an agent's does not. `answerQuestion` sets the field when `decision?.decidedBy === "workflow"`. Rejected: reading the setting in the plugin when the answer arrives, because the setting can change and a user can answer on "Lead decides" too.
   - Live card: the driver calls the dialog option `onAgentAnswer()` before `select` returns, next to `onNote`.
   - Card shown again after a restart: the field is saved in the picked outcome and in `restoredAnswer`.
3. **`mergeApproval.by` gets the value `"agent"`.** A helper `approvedByUser(approval)` (`by` is neither "lead" nor "agent") replaces the checks on `workflowLead()` and `by !== "lead"` around Done and the merge notice.
4. **The notice for an agent's approval is a separate event, not the Done card's heading.** The user may not see a subtask's Done card.
5. **Free text.** On a live card the plugin sends a `merge-not-yet` message that starts a turn. On a card shown again nothing is needed: the answer is itself a message that starts the lead's turn.
6. **`workflowLead()` stays** where it means "pi-gui archives this thread": the Done options, and `archiveOnSettle`, because "Merge and archive" can now be picked for a subtask lead.
7. **One sentence for a card that came back.** It says that the pull request left the queue and what a Merge option does. It is the same for every lead and does not say who decides, because that depends on the setting.

## Risks

- A subtask now joins the queue when its pull request is ready (checks passed, no conflicts), like other leads on "Ask me". Before, it joined as soon as the pull request was open. The merge can come later.
- The merge card does not read the review log, as for other leads on "Ask me". The gate into monitor does. A blocking finding that opens after monitor started no longer holds back a subtask's merge by itself: whoever answers the card decides.

## Size

The delta specs hold 19 scenarios. Four are new, and six are existing scenarios with new content. The other nine are copied unchanged, because a modified or replaced requirement lists all its scenarios. Keep it as one change: the merge card without the agent's mark would let the workflow lead's answer approve Done, and the mark without the card has no use.

## Review bar

What the scenario checks prove:

- The whole path in the desktop app: the merge card of a subtask lead reaches the workflow thread, waits for the answer, and the answer puts the task in the merge queue, on "Ask me" and on "Lead decides". The model and `gh` are scripted.
- The plugin records who approved, also from a card shown again. Free text on a live card reaches the lead and approves nothing.
- The driver keeps the mark on a live card and over a restart.
- Done and the merge notice follow from who approved. The card comes back after the task left the queue.
- The instructions of the subtask lead, the workflow lead and the babysitter hold the stated texts.

What they leave out (accepted risks):

- How well a live model words the merge question for the user.
- A real merge on GitHub. The merge queue does not change.
- The whole path over an app restart with the merge card open. Each part is checked alone.
- The look of the cards.
