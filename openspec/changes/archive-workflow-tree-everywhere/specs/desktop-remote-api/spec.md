## ADDED Requirements

### Requirement: Threads of an archived workflow are marked, not sent as workflow subtasks

For a thread that the desktop makes read-only for a workflow (`readOnlyEntryOf` kind "workflow"), the phone projection SHALL set `workflow_thread` only when that workflow thread is in the projected thread list. When the workflow thread is archived, the projection SHALL instead set `workflow_archived: true` and SHALL leave `workflow_thread` unset. A subtask lead of an archived workflow SHALL then be ranked like a thread with no task fields.

#### Scenario: A live lead of an archived workflow is a plain row marked workflow_archived

- **WHEN** the desktop state has an archived workflow thread F with a live subtask lead L1 and L1's live designer D1, and a live workflow thread G with a live subtask lead L2
- **THEN** L1's summary has `workflow_archived: true`, no `workflow_thread` and no `task_lead`; D1's summary has `workflow_archived: true`, `task_lead` L1 and no `workflow_thread`; L2's summary has `workflow_thread` G and no `workflow_archived`; and no summary for F is sent
- **AND** in the snapshot messages for a list budget that fits only some rows, L1 is ranked with the plain threads, before D1 and L2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a live lead of an archived workflow is a plain row marked workflow_archived"`
