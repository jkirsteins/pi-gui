# Tasks

Every code block below was run in a throwaway worktree and passed `pnpm lint`, `pnpm typecheck`, prettier and the e2e tests named here. Copy it as written.

Run e2e commands as written. The test harness already drops `PI_GUI_PROCESS_ROLE` and the other app variables. Run `pnpm lint`, `pnpm typecheck`, `pnpm check:architecture` and `pnpm test:baseline` with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE` in front, as CI has none of them.

## 1. Setup

- [x] 1.1 Make sure Electron is installed in the worktree. Run `pnpm install --frozen-lockfile`, then `cat node_modules/electron/path.txt`. If that file is missing (Node 26 stops Electron's own unzip early, see design.md Failure 3), run these commands from the worktree root:

  ```sh
  ZIP=$(ls ~/Library/Caches/electron/*/electron-v37.10.3-darwin-arm64.zip | head -1)
  cd node_modules/electron
  rm -rf dist && mkdir dist && ditto -x -k "$ZIP" dist
  [ -f dist/electron.d.ts ] && mv dist/electron.d.ts electron.d.ts
  printf 'Electron.app/Contents/MacOS/Electron' > path.txt
  cd ../..
  ```

  Verify: `node_modules/electron/dist/Electron.app/Contents/MacOS/Electron --version` prints `v37.10.3`. These files are ignored by git; commit nothing for this task.

## 2. Two parallel plan calls save one workflow

- [x] 2.1 In `apps/desktop/tests/helpers/scripted-openai-server.ts`, add a reply kind with several tool calls. In the `ScriptedReply` union, right after the `{ readonly tool: string; ... }` member, add:

  ```ts
    | {
        readonly tools: readonly {
          readonly tool: string;
          readonly args: Readonly<Record<string, unknown>>;
        }[];
      }
  ```

  In `answer()`, right after the `} else if ("tool" in next) { ... chunk({}, "tool_calls");` branch and before `} else if ("chunks" in next) {`, add:

  ```ts
        } else if ("tools" in next) {
          chunk(
            {
              role: "assistant",
              tool_calls: next.tools.map((call, index) => {
                calls += 1;
                return {
                  index,
                  id: `scripted-call-${calls}`,
                  type: "function",
                  function: { name: call.tool, arguments: JSON.stringify(call.args) },
                };
              }),
            },
            null,
          );
          chunk({}, "tool_calls");
  ```

  In the doc comment above `ScriptedReply`, change "a single tool call that pi runs before asking again" to "one or several tool calls that pi runs before asking again". Verify: `pnpm typecheck` exits 0.

- [x] 2.2 In `apps/desktop/tests/core/epic-workflow.spec.ts`, give `setup()` the option `twice`. Change its signature to:

  ```ts
  async function setup(
    options: {
      readonly noEdges?: boolean;
      readonly askCards?: boolean;
      readonly twice?: boolean;
    } = {},
  ) {
  ```

  In the scripted server's reply function, right after the line `if (!request.toolNames.includes("propose_epic_plan")) return { text: "Thread title" };`, add:

  ```ts
  if (last?.role === "user" && last.content.includes("as a workflow") && options.twice) {
    const call = {
      tool: "propose_epic_plan",
      args: { parent_task: "TASK-1", concurrency: 2, edges },
    };
    return { tools: [call, call] };
  }
  ```

- [x] 2.3 At the end of `apps/desktop/tests/core/epic-workflow.spec.ts`, add the test for the scenario "Two parallel plan calls in one thread save one workflow":

  ```ts
  test("two parallel plan calls in one thread save one workflow", async () => {
    test.setTimeout(120_000);
    const s = await setup({ twice: true });
    try {
      await createNamedThread(s.window, "Epic workflow");
      const composer = s.window.getByTestId("composer");
      await composer.fill("Run TASK-1 as a workflow");
      await composer.press("Enter");
      const openCards = async () => {
        const state = await getDesktopState(s.window);
        const dialogs =
          state.sessionExtensionUiBySession[
            `${state.selectedWorkspaceId}:${state.selectedSessionId}`
          ]?.pendingDialogs ?? [];
        return {
          workspaceId: state.selectedWorkspaceId,
          sessionId: state.selectedSessionId,
          requestIds: dialogs
            .filter((dialog) => dialog.title === "Run TASK-1 as a workflow?")
            .map((dialog) => dialog.requestId),
        };
      };
      await expect.poll(async () => (await openCards()).requestIds.length).toBe(2);
      // One card shows at a time, so both are answered through the Confirm button's own API at once.
      await s.window.evaluate(
        async ({ workspaceId, sessionId, requestIds }) => {
          await Promise.all(
            requestIds.map((requestId) =>
              globalThis.window.piApp!.respondToHostUiRequest(workspaceId, sessionId, {
                requestId,
                confirmed: true,
              }),
            ),
          );
        },
        await openCards(),
      );
      const toolResults = () =>
        s.server.requests
          .flatMap((request) => request.messages)
          .filter((message) => message.role === "tool")
          .map((message) => message.content);
      await expect.poll(() => toolResults().length).toBe(2);
      expect(
        toolResults().filter((text) => text.includes("The user approved the plan")),
      ).toHaveLength(1);
      expect(toolResults().filter((text) => text.includes("already runs a workflow"))).toHaveLength(
        1,
      );
      expect((await getDesktopState(s.window)).workflows).toHaveLength(1);
      await expect(s.window.locator(".session-row__workflow")).toHaveCount(1);
    } finally {
      await s.harness.close();
      await s.server.close();
    }
  });
  ```

  Run `pnpm exec prettier --write` on both edited test files. Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "two parallel plan calls in one thread save one workflow"` exits 0. The test passes on today's code; no product code changes for it. Commit and push, and open the draft pull request against `jk` with `--base jk`.

## 3. App.tsx back under its line limit

- [x] 3.1 Create `apps/desktop/src/features/conversation/schema-skew-notice.tsx` with exactly this content (the notice text is copied unchanged from `App.tsx`):

  ```tsx
  /** Warns that the thread's session file came from a newer pi. */
  export function SchemaSkewNotice({ onDismiss }: { readonly onDismiss: () => void }) {
    return (
      <div className="schema-skew-notice" role="status" data-testid="schema-skew-notice">
        <span className="schema-skew-notice__text">
          This session was written by a newer version of pi — some content may not display. Update
          pi-gui (or open it with the pi CLI) to see everything.
        </span>
        <button
          type="button"
          className="schema-skew-notice__dismiss"
          aria-label="Dismiss notice"
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    );
  }
  ```

- [x] 3.2 In `apps/desktop/src/app/App.tsx`, add `import { SchemaSkewNotice } from "../features/conversation/schema-skew-notice";` right after the `useSchemaSkewNotice` import. Replace the whole `<div className="schema-skew-notice" ...> ... </div>` inside `{schemaSkew.visible ? ( ... ) : null}` with `<SchemaSkewNotice onDismiss={() => schemaSkew.dismiss(selectedSessionKey)} />`. Do not change `eslint.config.mjs`; the limit stays at 1440. Verify: `wc -l apps/desktop/src/app/App.tsx` prints 1425; `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE pnpm lint` exits 0; `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/schema-skew-notice.spec.ts` exits 0 with 2 passed. Commit and push.

## 4. Integration checks

- [x] 4.1 Run each of the 8 `Verified by` commands in `openspec/specs/epic-workflow/spec.md` exactly as written, plus the one in this change's delta spec. Verify: all 9 exit 0 and each e2e command reports `1 passed`.
- [x] 4.2 Run `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck` and `pnpm test:baseline`, each prefixed with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE`. Verify: all 4 exit 0. (`pnpm format:check` already fails on `jk` because of older files under `openspec/`; it is not part of this task.)

## 5. Worktree threads run their project's epic (TASK-282)

- [x] 5.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, inside `setup()`'s `startScriptedOpenAiServer` callback, make the script skip the lifecycle's note. Replace the line `.find((m) => m.role === "user" || m.role === "tool");` with these two lines:

  ```ts
        // A worktree thread under the lifecycle gets a "Lifecycle: ..." note after the user's message.
        .find((m) => m.role === "tool" || (m.role === "user" && !m.content.startsWith("Lifecycle:")));
  ```

  Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts` exits 0 with 6 passed.

- [x] 5.2 In the same file, change `import { join } from "node:path";` to `import { dirname, join } from "node:path";` and add `startThreadFromSurface,` to the import list from `"../helpers/electron-app"`. At the end of the file, add the test for the scenario "A task worktree thread runs its project's epic as a workflow":

  ```ts
  test("a task worktree thread runs its project's epic as a workflow", async () => {
    test.setTimeout(120_000);
    const s = await setup();
    try {
      await startThreadFromSurface(s.window, {
        environment: "worktree",
        prompt: "Run TASK-1 as a workflow",
      });
      const before = await getDesktopState(s.window);
      const caller = before.workspaces.find((entry) => entry.id === before.selectedWorkspaceId)!;
      const project = before.workspaces.find((entry) => entry.path === s.project)!;
      expect(caller.kind).toBe("worktree");
      expect(caller.rootWorkspaceId).toBe(project.id);
      const card = s.window.locator("[data-question-card]");
      await expect(card).toContainText("Run TASK-1 as a workflow?");
      await expect(card.locator("tbody tr")).toHaveCount(2);
      await card.getByTestId("extension-dialog-confirm").click();
      await expect(s.window.getByRole("heading", { name: "Workflow: TASK-1" })).toBeVisible();
      await expect
        .poll(async () => leadOf(await getDesktopState(s.window), "TASK-1.2"))
        .toBeTruthy();
      const state = await getDesktopState(s.window);
      expect(state.workflows).toHaveLength(1);
      expect(state.workflows[0]).toMatchObject({
        workspaceId: caller.id,
        sessionId: before.selectedSessionId,
      });
      const lead = state.workspaces.find(
        (entry) => entry.id === leadOf(state, "TASK-1.2")!.workspaceId,
      )!;
      expect(lead.rootWorkspaceId).toBe(project.id);
      expect(dirname(lead.path)).toBe(dirname(caller.path));
      expect(await git(lead.path, "rev-parse", "HEAD")).toBe(s.originHead);
    } finally {
      await s.harness.close();
      await s.server.close();
    }
  });
  ```

  Run `pnpm exec prettier --write apps/desktop/tests/core/epic-workflow.spec.ts`. Verify it fails on today's code: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"` exits 1, failing at `toContainText("Run TASK-1 as a workflow?")`.

- [x] 5.3 In `apps/desktop/electron/application/app-store.ts`, right after the method `hasWorkflow(ref: SessionRef): boolean { ... }`, add:

  ```ts
    /** The project a thread's workspace belongs to: a worktree maps to its primary checkout. */
    projectWorkspaceIdOf(workspaceId: string): string {
      return (
        this.state.workspaces.find((workspace) => workspace.id === workspaceId)?.rootWorkspaceId ??
        workspaceId
      );
    }
  ```

  In `addWorkflow` in the same file, change `projectWorkspaceId: ref.workspaceId,` to `projectWorkspaceId: this.projectWorkspaceIdOf(ref.workspaceId),`.

  In `apps/desktop/electron/main.ts`, in the `workflows` entry passed to `createMainHostHandlers`, change `const result = await backlogOwner.getTasks(caller.workspaceId);` to:

  ```ts
  const result = await backlogOwner.getTasks(store.projectWorkspaceIdOf(caller.workspaceId));
  ```

  Change nothing else. Run `pnpm exec prettier --write` on both files. Verify: the 5.2 command now exits 0 with 1 passed, and `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts` exits 0 with 7 passed. Commit 5.1 to 5.3 together and push.

## 6. Integration checks after TASK-282

- [x] 6.1 Run each of the 8 `Verified by` commands in `openspec/specs/epic-workflow/spec.md` exactly as written, plus the 2 in this change's delta spec. Verify: all 10 exit 0 and each e2e command reports `1 passed`.
- [x] 6.2 Run `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck` and `pnpm test:baseline`, each prefixed with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE`. Verify: all 4 exit 0.

## Review fix round 1

Both fixes change only `apps/desktop/tests/core/epic-workflow.spec.ts`. No product code changes. The code below was run in a throwaway worktree at c3d017e9: the whole file gave 7 passed, and `pnpm lint` and `pnpm typecheck` exited 0.

- [x] R1.1 Start the parallel-calls thread from the New thread surface (finding at line 388). In the test "two parallel plan calls in one thread save one workflow", replace these four lines:

  ```ts
  await createNamedThread(s.window, "Epic workflow");
  const composer = s.window.getByTestId("composer");
  await composer.fill("Run TASK-1 as a workflow");
  await composer.press("Enter");
  ```

  with:

  ```ts
  await startThreadFromSurface(s.window, {
    environment: "local",
    prompt: "Run TASK-1 as a workflow",
  });
  ```

  Keep the rest of the test, including the one-step confirm through `respondToHostUiRequest`. That shortcut stays because a thread shows only one card at a time, so the surface cannot confirm both cards at once. Keep the `createNamedThread` import; other tests in the file use it. Why the test is still sound: with the check removed from `addWorkflow`, it fails with "Received length: 2". Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "two parallel plan calls in one thread save one workflow"` exits 0.

- [x] R1.2 Make the worktree scenario tell the primary checkout's backlog from the worktree's copy (finding at line 454). This implements the reworded scenario "A task worktree thread runs its project's epic as a workflow" in the delta spec: the uncommitted rename in the primary checkout, the worktree's copy still saying "Second", and the card listing "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third". In the test "a task worktree thread runs its project's epic as a workflow", insert this block right after `try {` and before `await startThreadFromSurface(...)`:

  ```ts
  // Only the primary checkout's working copy gets this title; the new worktree starts from the commit.
  const primaryTitle = "Second in the primary checkout";
  const listPath = join(s.project, "backlog", "fixture", "list.json");
  const list = JSON.parse(await readFile(listPath, "utf8")) as {
    tasks: { id: string; title: string }[];
  };
  await writeFile(
    listPath,
    JSON.stringify({
      ...list,
      tasks: list.tasks.map((task) =>
        task.id === "TASK-1.2" ? { ...task, title: primaryTitle } : task,
      ),
    }),
  );
  ```

  Right after `expect(caller.rootWorkspaceId).toBe(project.id);`, add this check, which fails if the fixture stops being distinguishable:

  ```ts
  expect(
    await readFile(join(caller.path, "backlog", "fixture", "list.json"), "utf8"),
  ).not.toContain(primaryTitle);
  ```

  Right after `await expect(card.locator("tbody tr")).toHaveCount(2);`, add:

  ```ts
  await expect(card.getByRole("listitem")).toHaveText([
    `TASK-1.2: ${primaryTitle}`,
    "TASK-1.3: Third",
  ]);
  ```

  Run `pnpm exec prettier --write apps/desktop/tests/core/epic-workflow.spec.ts`. Why it works: new worktrees start from `HEAD` (`buildWorktreeOptions`, `startPoint = "HEAD"`) and copy no uncommitted files, and `BacklogOwner.getTasks` runs the CLI on every call with no cache. Why it fails before the fix: with `BacklogOwner` listing all workspaces and `loadBacklog` passing `caller.workspaceId`, the card shows "TASK-1.2: Second", and the test fails at `toHaveText`. The PR head's version of this test passes in that case. Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"` exits 0.

- [x] R1.3 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts` and `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE pnpm lint`. Verify: 7 passed, and lint exits 0. Commit R1.1 to R1.3 together and push.

Refuted findings: none.

## Review fix round 2

- [x] R2.1 Check the exact title of TASK-1.2 in the caller worktree's backlog (finding at line 468). The scenario "A task worktree thread runs its project's epic as a workflow" says the worktree's backlog "still names TASK-1.2 "Second"". Today the test only checks that the primary-only title is absent, so a missing TASK-1.2 or another title also passes. In `apps/desktop/tests/core/epic-workflow.spec.ts`, in that test, replace:

  ```ts
  expect(
    await readFile(join(caller.path, "backlog", "fixture", "list.json"), "utf8"),
  ).not.toContain(primaryTitle);
  ```

  with:

  ```ts
  const worktreeList = JSON.parse(
    await readFile(join(caller.path, "backlog", "fixture", "list.json"), "utf8"),
  ) as { tasks: { id: string; title: string }[] };
  expect(worktreeList.tasks.find((task) => task.id === "TASK-1.2")?.title).toBe("Second");
  ```

  Change nothing else. `primaryTitle` is still used by the write before the thread starts and by the card check. Why it fails when it should: a Playwright `expect` check on four lists showed that the old check passes when TASK-1.2 is missing or titled "Unexpected title". The new check fails in both cases, and also for the primary title. It passes only for "Second". In an e2e run with TASK-1.2 committed as "Unexpected title", the test failed at this line (Expected "Second", Received "Unexpected title"). Verify: `pnpm exec prettier --check apps/desktop/tests/core/epic-workflow.spec.ts` exits 0; `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts` exits 0 with 7 passed; `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_GUI_LAG_PROBE pnpm lint` exits 0. Commit and push.

Refuted findings: none.
