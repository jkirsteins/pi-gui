## REMOVED Requirements

### Requirement: The lead starts each worker once

**Reason**: Review fix rounds now go to a fresh implementer, and pi-gui archives helpers, the designer and the reviewer. "Start each worker once" no longer holds for every stage.

**Migration**: Replaced by "The lead's instructions follow each worker's lifetime", which keeps the build and pr rule and adds the fix round, Merge and helper rules.

## ADDED Requirements

### Requirement: The lead's instructions follow each worker's lifetime

The lead's instructions SHALL say: the implementer is started once for build and pr and gets all later work there; each review fix round goes to a new implementer, with a brief whose parts they list; the archive commit and `gh pr ready` go to the current implementer; pi-gui archives the designer and the reviewer at Merge. The shared rules SHALL say pi-gui archives a helper once it has reported, and that more work goes to a new helper.

#### Scenario: Worker lifetimes in the lead's instructions

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) and the shared rules (`plugins/lifecycle/prompts/always.md`) are read
- **THEN** the Build section says the implementer is started once, that later work for it in build and pr goes to the same thread with `send_message_to_thread`, that workers are listed under Task state, that a second thread for a role is refused, and that a worker whose send fails with `Unknown thread` was archived and may be replaced; and `lead.md` does not contain "one implementer at a time"
- **AND** the Review section says each fix round goes to a new implementer started with `create_child_thread`, says the plugin archives the previous implementer first, names `Review fix round <N>`, the accepted findings and the pull request number as parts of its brief, and says the archive commit and `gh pr ready` go to the current implementer listed under Task state
- **AND** the Merge section says pi-gui archives the designer and the reviewer when the task enters Merge
- **AND** rule 10 of `always.md` says pi-gui archives a helper once its report has reached you, and to start a new helper for more work
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts each worker once per phase and starts a new helper for follow-up work"`
