## 1. Share the children in state copies

- [x] 1.1 Merge `origin/jk` into the branch. Write `apps/desktop/tests/unit/state-copies.spec.ts` with the 3 tests named in the spec, as described in `design.md` under Tests. Run it and see it fail.
- [x] 1.2 Add `orchestrationStateView(state)` and `copyStateSharingChildren(state)` to `apps/desktop/electron/application/app-store-utils.ts`, exactly as described in `design.md`.
- [x] 1.3 In `apps/desktop/electron/application/app-store.ts`, change the `orchestrationState` callback to `orchestrationState: () => orchestrationStateView(this.state)`, and replace all 18 `structuredClone(this.state)` calls with `copyStateSharingChildren(this.state)`. Leave the `workspaceState()` callback and every other `structuredClone` as they are.
- [x] 1.4 Run the 3 `Verified by` commands, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`. Commit this change folder with the code and push.

## Review fix round 1

Both fixes change only the test `apps/desktop/tests/unit/state-copies.spec.ts`, in the test "a whole-state copy shares the children and copies the rest". No product code changes. No scenario text and no `Verified by` command changes. The designer ran this exact test in a scratch copy of 65c656a3: it passes on the clean code, and it fails on both reviewer mutations and on a one-level workspace copy (`workspaces.map((w) => ({ ...w }))`). Prettier, ESLint and the desktop typecheck are clean on it.

- [x] R1.1 (finding 1, accepted under blocking rule 3: the review bar says the source has no whole-state deep copy left, and the reviewer showed `structuredClone({ ...this.state })` in `snapshot()` passes). Replace the regex source check with a TypeScript syntax-tree check of every call.
  - Add `import ts from "typescript";` after the `@playwright/test` import.
  - Add this function above `makeChild`:
    ```ts
    function callArguments(source: string, callee: string): string[] {
      const file = ts.createSourceFile("app-store.ts", source, ts.ScriptTarget.Latest, true);
      const found: string[] = [];
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === callee
        ) {
          found.push(node.arguments.map((argument) => argument.getText(file)).join(", "));
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
      return found;
    }
    ```
  - In the test, replace the last two lines (`expect(appStoreSource).not.toMatch(/structuredClone.../)` and `expect(appStoreSource).toContain("copyStateSharingChildren(this.state)")`) with:
    ```ts
    expect(callArguments(appStoreSource, "structuredClone")).toEqual([
      "this.state.workspaces",
      "this.state.childThreadLinks",
      "this.taskWorkbenchTemplatesBySession.get(sessionKey(target)) ?? null",
    ]);
    expect(
      callArguments(appStoreSource, "copyStateSharingChildren").filter(
        (args) => args === "this.state",
      ),
    ).toHaveLength(18);
    ```
  - Why it fails before the fix: any new `structuredClone` call in `app-store.ts`, whatever its spelling, adds an entry that is not in the exact list. A site that stops using the helper drops the count below 18.
- [x] R1.2 (finding 2, accepted under blocking rule 3: the review bar says the copy still deep-copies the other fields, shown for `workspaces`, and the reviewer showed `workspaces: [...workspaces]` passes). Check object identity below the array.
  - Change the fixture: before `const workspace = {`, add `const session = { id: "session-1", title: "Session" };`, and set the workspace's `sessions: [session]` instead of `sessions: []`.
  - After `expect(copy.workspaces).toEqual(state.workspaces);`, add:
    ```ts
    expect(copy.workspaces[0]).not.toBe(workspace);
    expect(copy.workspaces[0]?.sessions[0]).not.toBe(session);
    ```
  - Why it fails before the fix: a shallow array copy keeps `workspace` as the same object, and a one-level copy keeps `session` as the same object.
- [x] R1.3 Run `pnpm exec prettier --write apps/desktop/tests/unit/state-copies.spec.ts`, then the 3 `Verified by` commands, ESLint on the file and `pnpm typecheck`. Prove both checks: put `return structuredClone({ ...this.state });` in `snapshot()` and see the test fail, then restore; put `const { orchestrationChildren, workspaces, ...rest } = state; return { ...structuredClone(rest), workspaces: [...workspaces], orchestrationChildren };` in `copyStateSharingChildren` and see the test fail, then restore. Commit this `tasks.md` with the test and push.
