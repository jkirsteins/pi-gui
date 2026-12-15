## ADDED Requirements

### Requirement: The merge card and the merged Done card show the pull request and the summary

The plugin SHALL keep the latest `pi-gui:pull-requests` list pushed for its own thread, only items with a positive number and a `https://github.com/` URL. The body of the merge card and of the Done card for a merged pull request SHALL be the task's pull request as `[#<number>](<url>)` (the one with the card's number), then the summary; a missing part is left out, and an empty body shows the heading alone. Building a card's body SHALL NOT wait or call `gh`.

#### Scenario: The merge card shows the pull request link and the summary

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose event bus delivers emitted events to listeners, in a temporary git task worktree whose task state is stage monitor, task name "ship it" and summary "Ships it.", the session id is "s" and holds the lead role, the context has a UI, and a fake `gh` first on `PATH` logs every call and prints a ready pull request numbered 21
- **AND** after `session_start` the bus gets `pi-gui:pull-requests` with session id "s" and the items number 9 with URL "https://github.com/o/r/pull/9" and number 21 with URL "https://github.com/o/r/pull/21", and `agent_settled` is fired
- **AND** the same is done in a fresh worktree with no summary and no push, and in a fresh worktree with summary "Ships it." and a push for session id "other"
- **THEN** in the first, `select` was called once, the first line of its title is "PR #21 is ready. Merge it?", the rest of the title, trimmed, is exactly `[#21](https://github.com/o/r/pull/21)`, a blank line and `Ships it.`, and the fake `gh` was called exactly once
- **AND** in the second, the title is exactly "PR #21 is ready. Merge it?"
- **AND** in the third, the rest of the title, trimmed, is exactly `Ships it.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge card shows the pull request link and the summary"`

## REMOVED Requirements

### Requirement: The cards show the pull request the app tracks and the summary

**Reason**: It covered the merge card and the archive card. The archive card is removed (task-archive). The rule moves to "The merge card and the merged Done card show the pull request and the summary". The Done card's body is checked in task-stages ("A merged pull request without a recorded approval shows the Done card").

**Migration**: The test "the archive card shows the pull request link and the summary" in `plugins/lifecycle/test/archive-offer.test.ts` is deleted with that file. The merge card test keeps its name.
