## Context

`settleMonitor` in `plugins/lifecycle/extensions/lifecycle.ts` branches on `workflowLead()` and joins the merge queue with no card. All other parts of the question channel already handle a merge card: the route in `crates/pi-client-core/src/thread_cards.rs` sends any choice of a subtask lead to the workflow thread, and `app-store-workflows.ts` enforces the setting.

## Decisions

1. **Remove the branch, add no other.** `settleMonitor` always calls `decider(ctx)`. For a subtask lead it returns `decides: false`, so the code falls through to `offerMerge`.
2. **The answer carries `byAgent?: true`.** The plugin must know who approved, because a user's approval covers Done and an agent's does not. `answerQuestion` sets the field unless the user answered (see "Review fix round 1"). Rejected: reading the setting in the plugin when the answer arrives, because the setting can change and a user can answer on "Lead decides" too.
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

The delta specs hold 20 scenarios. Five are new, and six are existing scenarios with new content. The other nine are copied unchanged, because a modified or replaced requirement lists all its scenarios. Keep it as one change: the merge card without the agent's mark would let the workflow lead's answer approve Done, and the mark without the card has no use.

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

## Review fix round 1

**Finding 1, the agent's claim is taken as proof: accepted.** On "Lead decides", `answerQuestion` accepts `decided_by: "user"` with no card put to the user. The answer then has no `byAgent`, so it skips Done and the merge notice.

- Fix: main sets `byAgent` from what it saw, not from the claim. The mark is absent only when the user picked the answer (`picked`), or closed the agent's card about it with no pick (`closedByUser`) and the agent then passes it on as the user's. An answer the agent decides itself after a closed card has the mark. "Ask me" already uses this rule to accept a passed-on answer. It holds for every choice card, with no branch for merges.
- The answer itself is still accepted on "Lead decides", so none is lost. If the user typed the merge in the workflow thread with no card open, it counts as the agent's: the Done card follows by its setting, and there is a merge notice. The same happens when the app restarts between the closed card and the answer, because `closedByUser` is in memory. Both only ask or tell the user more.
- Accepted: closing a card with Dismiss also counts, as on "Ask me" today. pi-gui does not judge what a reply means; the workflow lead does.

**Finding 2, a typed reply can approve: refuted.** A user who types a clear yes to the merge has answered. pi-gui asks the workflow lead to pass that answer on as the user's, and `join_merge_queue` treats a typed "merge" the same way. The answer reaches the merge card only after main saw the user close the card, so it is not a claim without a source. Free text that is no option still approves nothing.

- The trace showed the opposite fault. The instructions say to pass the reply on "in their words", so "yes, merge it" is no option, approves nothing, and the user's yes is lost. Fix: both texts tell the agent to give the card's own answer when the reply means one, and the user's words otherwise.

**Finding 3, an old answer approves a later card: accepted.** A driver run on the pull request's head confirmed it: after the answer was delivered and two more runs ended, the same card returned "Yes" and showed nothing.

- It is older than this change, and ordinary leads have it too. Before this change the card that came back had the same text as the first one, so one restored Merge answer was enough.
- `restoredAnswerOption` must not skip delivered answers. A delivered answer is its main use: the lead reads the answer to "Approve design", calls `set_stage` again, and the same card must take the answer. It also stops the merge card from returning right after a restored "Not yet".
- Fix: the card says when the pull request left the queue. Each leave is a new question, so its text differs and the old answer does not match. The driver does not change. A card shown again after a restart keeps its text, so its own answer still works.
- The time is a new optional field `mergeDeclinedAt`. `mergeDeclined` stays a number: a changed type would make a running task forget that the user removed its pull request.

**Contract changes:** one new scenario (finding 1), and two extended ones: the workflow thread's instructions (finding 2) and leaving the queue (finding 3).

## Review fix round 2

**Finding 3, two leaves can give the same card: accepted (rule 2).** The invariant is that no old answer approves a merge. Round 1 made the card differ by the time of the leave, to the second. That is not an identity.

- Within one second it is not reachable in practice: the first leave, an app restart, the answer, the rejoin and the second leave would all have to fit. A clock that steps back can reach it, but the second leave must then land on the same second. Both are very unlikely. The fix is still right, because it is smaller than the code it replaces and needs no argument about odds.
- Fix: count the leaves. The task state keeps `mergeLeaves`, which each leave raises by one and nothing lowers or removes. The card says "Times this task left the queue: 2." in place of the time. It replaces `mergeDeclinedAt`, so there is one mechanism and no clock. The driver does not change.
- The count must survive a join, unlike `mergeDeclined`. If a join removed it, every card that came back would say 1. Every state write in the plugin copies the fields it does not change, so the count stays for the whole task.
- The count is for the task, not for one pull request. The card's heading already names the pull request.
- Rejected: milliseconds on the card. They read badly, and a clock that steps back still breaks them.

**Contract changes:** the scenario "Leaving the queue clears the approval, tells the lead, and the card comes back" and its requirement name the count in place of the time. No scenario is added or removed.
