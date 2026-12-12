## Context

`interaction` in `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts` sets `target` to the target's `data-testid`, else its lowercased tag name, else `unknown`. The raw test id goes into the recording.

## Decisions

### Normalize at record time, no hashing

The renderer cleans the target before it adds the record. A hash of a path is still linkable, so we do not hash.

### The rule

Given the raw test id `id`:

1. If `id` is empty or missing, use the tag name fallback (unchanged).
2. If `id` starts with a prefix in `DYNAMIC_TEST_ID_PREFIXES`, record the prefix without its trailing dash.
3. Else, record `id` unchanged.

`DYNAMIC_TEST_ID_PREFIXES` is `["diff-panel-reviewed-", "tree-row-"]`.

### Why only these two prefixes

A grep of `apps/desktop/src` finds six template-literal test ids. We checked where each suffix comes from:

| Test id | Suffix source | Project data? |
|---|---|---|
| `diff-panel-reviewed-${file.path}` | repository file path | yes |
| `tree-row-${row.node.id}` | session tree entry id | yes (session data, unbounded) |
| `open-in-editor-${editor.id}` | fixed list of editors | no |
| `scheduled-task-filter-${entry.id}` | fixed `FILTERS` constant | no |
| `workbench-tab-${toolId}` | app workbench tool ids | no |
| `${textareaTestId}-surface` | `composer`, `new-thread-composer` | no |

Non-literal test ids (`secondary-surface` `testId`, `resource-list` `testId`, `${customizeTab}-surface`) also come from fixed app values.

Only the first two carry project or session data. The others are a small fixed set and help to tell lag sources apart, so `workbench-tab-files` and similar stay as they are.

## Spikes

- The unit command `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "<name>"` passes for an existing test ("a hidden window makes no blocks", 1 passed) and exits 1 when no test matches the name. Run in the primary checkout, because this worktree has no installed dependencies yet.
- `LagEventEntry.target` is a plain object with `tagName` and `getAttribute`, so a unit test can pass a fake target without a DOM.

## Risks and left out

- No generic guard for future dynamic test ids. Every current non-prefixed test id comes from fixed app values, so a guard would serve only a later need. A future test id with project data in it would be recorded as is. Whoever adds such an id must add its prefix to `DYNAMIC_TEST_ID_PREFIXES`.
