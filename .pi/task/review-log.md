# Review log: PR #11 parent-thread-child-activity

- [ ] NOTE: apps/desktop/tests/core/sidebar-child-activity.spec.ts:198 `selectSession` on the collapsed child always fails first (the child row is not rendered after `collapseParent`), so the `.catch()` fallback runs only after the full assertion timeout (test takes about 32s). The path is deterministic, so clicking "Expand children of Lead task" directly before `selectSession` would give the same proof without the wasted wait or the retry-shaped code (apps/desktop/tests/AGENTS.md "Flaky tests" discourages retry patterns).
