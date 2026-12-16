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

| Test id                             | Suffix source                                                                                         | Project data?                 |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| `diff-panel-reviewed-${file.path}`  | repository file path                                                                                  | yes                           |
| `tree-row-${row.node.id}`           | session tree entry id                                                                                 | yes (session data, unbounded) |
| `open-in-editor-${editor.id}`       | fixed editor catalog (`editor-catalog.ts`)                                                            | no                            |
| `scheduled-task-filter-${entry.id}` | fixed `FILTERS` constant                                                                              | no                            |
| `workbench-tab-${toolId}`           | `toolRefId`: a built-in kind, or for an extension `["extension",<hash of its source path>,<view id>]` | yes, for extension tabs       |
| `${textareaTestId}-surface`         | `composer`, `new-thread-composer`                                                                     | no                            |

Non-literal test ids (`secondary-surface` `testId`, `resource-list` `testId`, `${customizeTab}-surface`) also come from fixed app values.

Only the first two carry project or session data. The others are a small fixed set and help to tell lag sources apart, so `workbench-tab-files` and similar stay as they are.

## Spikes

- The unit command `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "<name>"` passes for an existing test ("a hidden window makes no blocks", 1 passed) and exits 1 when no test matches the name. Run in the primary checkout, because this worktree has no installed dependencies yet.
- `LagEventEntry.target` is a plain object with `tagName` and `getAttribute`, so a unit test can pass a fake target without a DOM.

## Risks and left out

- No generic guard for future dynamic test ids. Every current non-prefixed test id comes from fixed app values, so a guard would serve only a later need. A future test id with project data in it would be recorded as is. Whoever adds such an id must add its prefix to `DYNAMIC_TEST_ID_PREFIXES`.

## Review fix round 1

The review found that extension workbench tabs leak data. `toolRefId` in `apps/desktop/contracts/workbench.ts` returns `JSON.stringify(["extension", extensionId, viewId])` for an extension tool. `extensionId` is a SHA-256 prefix of the extension's resolved source path (`electron/extensions/extension-view-source.ts`), and `viewId` is chosen by the extension, which can be project-local. Built-in kinds are only `files`, `changes` and `terminal`, so no built-in tab id starts with `workbench-tab-[`.

Decision: a test id that starts with `workbench-tab-[` is recorded as the fixed target `workbench-tab-extension`. Built-in tab ids stay unchanged. The prefix list becomes a list of pairs: a prefix and the target to record.

Re-check of the other dynamic ids: `open-in-editor-` uses ids from the fixed editor catalog, `scheduled-task-filter-` uses the fixed `FILTERS` constant, `${textareaTestId}-surface` and `${customizeTab}-surface` use fixed app values (`composer`, `new-thread-composer`, `skills`, `extensions`). None carries project data.
