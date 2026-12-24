## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, the script, the instructions text and the file paths. Use them as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Guardrail script (design Decision 3)

- [ ] 1.1 Write `apps/desktop/tests/unit/bootstrap-guardrails.spec.ts` with the four tests of the requirement "The guardrail script checks staged files", named exactly as the `-g` patterns in the spec. Follow design section 5. See them fail.
- [ ] 1.2 Create `apps/desktop/resources/bootstrap/guardrails.sh` with the exact content from Decision 3, mode 755 (`git update-index --chmod=+x`).
- [ ] 1.3 Add the `extraResources` entry from Decision 3 to `apps/desktop/electron-builder.yml`.
- [ ] 1.4 Run each of the four `Verified by` commands.

## 2. Instructions and the built-in (Decisions 2 and 4)

- [ ] 2.1 Write `apps/desktop/tests/unit/bootstrap-instructions.spec.ts` with the test "the bootstrap instructions cover every part" (design section 5). See it fail.
- [ ] 2.2 Create `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` with `BOOTSTRAP_HEADING` and `bootstrapInstructions` returning the exact text of Decision 4.
- [ ] 2.3 Add `BOOTSTRAP_FLAG` to `apps/desktop/contracts/extension-flags.ts`. Create `apps/desktop/electron/extensions/project-bootstrap.ts` with `bootstrapRoot` and `createProjectBootstrapBuiltin`. Add `PROJECT_BOOTSTRAP_BUILTIN_NAME` and `bootstrapRoot` to `apps/desktop/electron/runtime/runtime-config.ts`, register the built-in in `apps/desktop/electron/runtime/runtime-builtins.ts`, and set `bootstrapRoot` in `apps/desktop/electron/main.ts`. Fix every other `RuntimeStaticConfig` the type checker reports.
- [ ] 2.4 Run the `Verified by` command of "The instructions text covers every part".

## 3. Create marks the thread (Decision 1)

- [ ] 3.1 In `apps/desktop/tests/core/new-project.spec.ts`, write "only the new project thread gets the bootstrap instructions, also after a restart" and "a bootstrap thread sees a user-added and a bundled mcp server" (design section 5). Import `BOOTSTRAP_HEADING` from the prompt file. See the first fail.
- [ ] 3.2 Add `isBuiltinExtensionEnabled` to `WorkspaceOwnerHost` and fill it in `apps/desktop/electron/application/app-store.ts`. Widen `beginThreadStart`'s input with `appFlags`. In `createNewProject`, pass `appFlags: { [BOOTSTRAP_FLAG]: true }` when the built-in is enabled.
- [ ] 3.3 Run both `Verified by` commands, then the whole `pnpm --dir apps/desktop run test:core:new-project` to see the older New project tests still pass.

## 4. Close

- [ ] 4.1 Run the repository's baseline checks from `docs/ci-baseline.md` that cover `apps/desktop` (type check, lint, unit tests). Fix what this change broke, for example a test that lists every pi-gui built-in.
- [ ] 4.2 Review the diff for unused code and duplicate paths. Run `openspec validate bootstrap-agent --strict`.
