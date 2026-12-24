## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, the script, the instructions text and the file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Guardrail script (design Decision 3)

- [x] 1.1 Write `apps/desktop/tests/unit/bootstrap-guardrails.spec.ts` with the four tests of the requirement "The guardrail script checks staged files", named exactly as the `-g` patterns in the spec. Follow design section 5. See them fail.
- [x] 1.2 Create `apps/desktop/resources/bootstrap/guardrails.sh` with the exact content from Decision 3, mode 755 (`git update-index --chmod=+x`).
- [x] 1.3 Add the `extraResources` entry from Decision 3 to `apps/desktop/electron-builder.yml`.
- [x] 1.4 Run each of the four `Verified by` commands.

## 2. Instructions and the built-in (Decisions 2 and 4)

- [x] 2.1 Write `apps/desktop/tests/unit/bootstrap-instructions.spec.ts` with the test "the bootstrap instructions cover every part" (design section 5). See it fail.
- [x] 2.2 Create `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` with `BOOTSTRAP_HEADING` and `bootstrapInstructions` returning the exact text of Decision 4.
- [x] 2.3 Add `BOOTSTRAP_FLAG` to `apps/desktop/contracts/extension-flags.ts`. Create `apps/desktop/electron/extensions/project-bootstrap.ts` with `bootstrapRoot` and `createProjectBootstrapBuiltin`. Add `PROJECT_BOOTSTRAP_BUILTIN_NAME` and `bootstrapRoot` to `apps/desktop/electron/runtime/runtime-config.ts`, register the built-in in `apps/desktop/electron/runtime/runtime-builtins.ts`, and set `bootstrapRoot` in `apps/desktop/electron/main.ts`. Fix every other `RuntimeStaticConfig` the type checker reports.
- [x] 2.4 Run the `Verified by` command of "The instructions text covers every part".

## 3. Create marks the thread (Decision 1)

- [x] 3.1 In `apps/desktop/tests/core/new-project.spec.ts`, write "only the new project thread gets the bootstrap instructions, also after a restart" and "a bootstrap thread sees a user-added and a bundled mcp server" (design section 5). Import `BOOTSTRAP_HEADING` from the prompt file. See the first fail.
- [x] 3.2 Add `isBuiltinExtensionEnabled` to `WorkspaceOwnerHost` and fill it in `apps/desktop/electron/application/app-store.ts`. Widen `beginThreadStart`'s input with `appFlags`. In `createNewProject`, pass `appFlags: { [BOOTSTRAP_FLAG]: true }` when the built-in is enabled.
- [x] 3.3 Run both `Verified by` commands, then the whole `pnpm --dir apps/desktop run test:core:new-project` to see the older New project tests still pass.

## 4. Close

- [x] 4.1 Run the repository's baseline checks from `docs/ci-baseline.md` that cover `apps/desktop` (type check, lint, unit tests). Fix what this change broke, for example a test that lists every pi-gui built-in.
- [x] 4.2 Review the diff for unused code and duplicate paths. Run `openspec validate bootstrap-agent --strict`.

## Review fix round 1

- [x] R1.1 (finding 1, non-ASCII path; finding 2, type change `T`. Rule 1, demonstrated defect; both reproduced in `/tmp/review-spike`, design Assumption 9.) Replace `apps/desktop/resources/bootstrap/guardrails.sh` with the exact script in design Decision 3. It adds `TAB=$(printf '\t')` and loops over `git -c core.quotePath=false diff --cached --raw --no-abbrev --no-renames --diff-filter=d`. It takes the path after the first tab, takes the blob id as the 4th space-separated field, skips an entry whose `git cat-file -t` is not `blob`, and reads the size with `git cat-file -s "$blob"` and the content with `git cat-file blob "$blob"`. Keep mode 755. Tests: in `apps/desktop/tests/unit/bootstrap-guardrails.spec.ts`, extend "a mid-size file warns and an oversized file is blocked" with the two new WHEN/THEN pairs of its scenario, each in its own fresh `makeRepo()`:
  - Non-ASCII: write 1200000 bytes to `"caf\u00e9.bin"` (keep the `\u00e9` escape in the source, so the file stays ASCII) and commit. Expect a non-zero code, `hasCommit(dir)` false, and `output` to contain `"caf\u00e9.bin"`. It fails before the fix: the old script commits the file (exit 0).
  - Type change: `symlinkSync("scripts/guardrails.sh", join(dir, "asset.txt"))`, commit and expect code 0. Then `rmSync(join(dir, "asset.txt"))`, write 1200000 bytes to `asset.txt` and commit. Expect a non-zero code, and `git ls-tree HEAD asset.txt` output to start with `120000` (still the symlink). It fails before the fix: the old script commits the replacement.
  - Add no platform skip. Unit specs run on macOS and Linux only; Windows CI runs only `tests/unit/changed-files.spec.ts`.
  - Commit the spec edit of this round (`specs/project-bootstrap/spec.md`, `design.md`, this section) together with this fix.
- [x] R1.2 (finding 3, Rule 3: the check missed a covered failure, shown by the reviewer's mutation that printed the unquoted password.) In "staged text that looks like a secret is blocked", replace the string list with pairs `{ content, secret }`, and assert `expect(result.output).not.toContain(secret)`:
  - `{ content: "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEAexamplebody\n", secret: "MIIEpAIBAAKCAQEAexamplebody" }`
  - `{ content: "key = AKIAABCDEFGHIJKLMNOP\n", secret: "AKIAABCDEFGHIJKLMNOP" }`
  - `` { content: `token ghp_${"a1B2".repeat(9)}\n`, secret: `ghp_${"a1B2".repeat(9)}` } ``
  - `{ content: "key sk-abcdefghijklmnopqrstuvwxyz123456\n", secret: "sk-abcdefghijklmnopqrstuvwxyz123456" }`
  - `{ content: "slack xoxb-1234567890-abcdefghij\n", secret: "xoxb-1234567890-abcdefghij" }`
  - `{ content: 'password = "hunter2hunter2"\n', secret: "hunter2hunter2" }`
  Proof: copy the script to a temp file, add `git cat-file blob "$blob" | grep -o 'hunter2hunter2' >&2` before the secret message, point the test's `script` at the copy once, see the test fail, then restore. Do not commit the mutation.
- [x] R1.3 (finding 4, Rule 3: the check missed a covered failure, shown by moving the mapping to `files`.) In "the bootstrap instructions cover every part" in `apps/desktop/tests/unit/bootstrap-instructions.spec.ts`, replace the regex with a parse: `import { parse } from "yaml";` then `const config = parse(builder) as { extraResources?: unknown[] };` and `expect(config.extraResources).toContainEqual({ from: "resources/bootstrap", to: "bootstrap" });`. `yaml` 2.9.0 is already a dependency of `apps/desktop`. Proof: move the two lines under `files:` in a scratch copy of the yml, point the test at it once, see it fail, then restore.
- [x] R1.4 (finding 5, Rule 5: `apps/desktop/tests/AGENTS.md` "Simulate user behavior through Playwright first. Do not add IPC/state shortcuts for visible behavior unless the product surface does not exist yet". The New thread view exists, and `createNamedThread` with its default `local` environment creates the session over IPC.) In "only the new project thread gets the bootstrap instructions, also after a restart" in `apps/desktop/tests/core/new-project.spec.ts`, replace `createNamedThread(window, "Ordinary thread")` and the fill/press that follows with `await startThreadFromSurface(window, { environment: "local", prompt: "ordinary thread message", workspaceName: "boot-app" });` from `apps/desktop/tests/helpers/electron-app.ts`. It opens New thread, picks the project, picks Local, types the prompt and clicks Start thread. Keep the `expect.poll(... requestWithUser(second, "ordinary thread message"))` and the `not.toContain(BOOTSTRAP_HEADING)` check. Drop the `createNamedThread` import if nothing else uses it.
- [x] R1.5 Run the `Verified by` commands of all four guardrail scenarios, of "The instructions text covers every part", and of "Only the New project thread gets the instructions, also after a restart". Commit and push.

Refuted: none.
