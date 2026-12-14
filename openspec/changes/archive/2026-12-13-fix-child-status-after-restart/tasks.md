## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.
- [x] 0.2 Run `pnpm install` and `pnpm build:shared` in the worktree root. The worktree has no `node_modules` yet, and the typecheck needs the built shared packages.

## 1. Tests first (four fail before section 2)

- [x] 1.1 Create `apps/desktop/tests/unit/orchestration-restart-status.spec.ts` with exactly this content (the designer ran it; it is already formatted and lint-clean):

```ts
import { expect, test } from "@playwright/test";
import type {
  OrchestrationChildThread,
  OrchestrationEvidenceRecord,
  OrchestrationSupervisionLoop,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createOrchestrationOwner,
  nextSupervisionRunAt,
} from "../../electron/orchestration/app-store-orchestration";

const past = "2026-12-01T00:00:00.000Z";
const parentRef = { workspaceId: "ws", sessionId: "parent" };

const workerReport = (childId: string): OrchestrationEvidenceRecord => ({
  id: `worker:${childId}-reply`,
  childThreadId: childId,
  kind: "worker_report",
  source: "worker-reported",
  status: "reported",
  title: "Worker reported output",
  detail: "Done.",
  createdAt: past,
});

const commandRecord = (childId: string): OrchestrationEvidenceRecord => ({
  id: `command:${childId}-call`,
  childThreadId: childId,
  kind: "command",
  source: "command",
  status: "passed",
  title: "Command or tool run",
  detail: "ls",
  command: "ls",
  toolName: "bash",
  createdAt: past,
});

const createdRecord = (childId: string): OrchestrationEvidenceRecord => ({
  id: `created:${childId}`,
  childThreadId: childId,
  kind: "orchestrator_acceptance",
  source: "orchestrator-accepted",
  status: "accepted",
  title: "Child thread created",
  detail: "goal",
  createdAt: past,
});

// The loop as the app saved it before the fix: queued, monitoring, due long ago.
const staleLoop: OrchestrationSupervisionLoop = {
  id: "loop",
  status: "monitoring",
  gate: "continue",
  intervalMs: 60_000,
  iterationCount: 5_332,
  lastCheckedAt: past,
  nextRunAt: past,
  reason: "Child queued; waiting for the run to start.",
  lastChildStatus: "queued",
};

function child(id: string, ran: boolean | "command"): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId: "parent",
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal: id,
    status: "queued",
    latestTranscript: id,
    transcript: [],
    evidence:
      ran === "command"
        ? [commandRecord(id), createdRecord(id)]
        : ran
          ? [workerReport(id), createdRecord(id)]
          : [createdRecord(id)],
    supervisionLoop: { ...staleLoop, id: `loop-${id}` },
    createdAt: past,
    updatedAt: past,
  };
}

/** The app right after a restart: children read from disk, no child transcript loaded. */
function restarted(
  children: readonly OrchestrationChildThread[],
  archived: readonly string[] = [],
) {
  let current = children;
  const sessions = ["parent", ...children.map((entry) => entry.childSessionId)].map(
    (id) =>
      ({
        id,
        title: id,
        status: "idle",
        updatedAt: past,
        preview: "",
        ...(archived.includes(id) ? { archivedAt: past } : {}),
      }) as unknown as SessionRecord,
  );
  const workspaces = [
    { id: "ws", name: "ws", path: "/ws", kind: "primary", sessions } as unknown as WorkspaceRecord,
  ];
  const archiveWrites: string[] = [];
  const parentMessages: string[] = [];
  const host = {
    deliverBackgroundInstruction: async (_ref: SessionRef, text: string) => {
      parentMessages.push(text);
      return undefined;
    },
    initialize: async () => undefined,
    orchestrationChildren: () => current,
    orchestrationState: () => ({ workspaces, orchestrationChildren: current }),
    replaceOrchestrationChildren: (next: readonly OrchestrationChildThread[]) => {
      current = next;
    },
    sessionFromState: (ref: SessionRef) => sessions.find((entry) => entry.id === ref.sessionId),
    ensureSessionReady: async () => undefined,
    lastRunOutcome: () => undefined,
    archiveIdleSession: async (ref: SessionRef) => {
      archiveWrites.push(ref.sessionId);
    },
    turnStartPending: () => false,
    getQueuedComposerMessages: () => [],
    transcriptFor: () => [],
    transcriptForKey: () => [],
    isTranscriptLoaded: () => false,
    schedulePersistUiState: () => undefined,
    persistUiState: async () => undefined,
    emit: () => undefined,
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  return { owner, children: () => current, archiveWrites, parentMessages };
}

test("a child that finished before a restart lists as complete", () => {
  const app = restarted([child("done", true)]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "done")).toMatchObject({ status: "complete" });
});

test("a child whose only start evidence is a command lists as complete after a restart", () => {
  const app = restarted([child("tools", "command")]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "tools")).toMatchObject({ status: "complete" });
});

test("a child that never started stays queued after a restart", () => {
  const app = restarted([child("fresh", false)]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "fresh")).toMatchObject({ status: "queued" });
});

test("no supervision loop ticks for finished or archived children after a restart", async () => {
  const app = restarted(
    [child("done", true), child("archived-done", true), child("archived-fresh", false)],
    ["archived-done", "archived-fresh"],
  );
  app.owner.reconcileDueSupervisionLoops();
  await app.owner.childNoticesSettled();
  expect(app.parentMessages).toEqual([]);
  expect(nextSupervisionRunAt(app.children())).toBeUndefined();
  const loops = Object.fromEntries(
    app.children().map((entry) => [entry.id, entry.supervisionLoop]),
  );
  expect(loops["done"]).toMatchObject({ gate: "wake" });
  expect(loops["archived-done"]).toMatchObject({ status: "stopped" });
  expect(loops["archived-fresh"]).toMatchObject({ status: "stopped" });
});

test("a child that finished before a restart can be archived", async () => {
  const app = restarted([child("done", true)]);
  const result = await app.owner.archiveChildThreadsToolResult(parentRef, ["done"]);
  expect(result.details.skipped).toEqual([]);
  expect(app.archiveWrites).toEqual(["done"]);
});
```

- [x] 1.2 From the worktree root, run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts`. Expect exactly four failures: "lists as complete" (gets `queued`), "only start evidence is a command" (gets `queued`), "no supervision loop ticks" (`nextSupervisionRunAt` returns a date) and "can be archived" (skipped with "Child thread has not started its work"). "never started stays queued" passes. If the result differs, stop and report to the lead.

## 2. Implementation

All edits are in `apps/desktop/electron/orchestration/app-store-orchestration.ts`. Change nothing else in the file; TASK-281.5 edits the same file in parallel.

- [x] 2.1 `hasStartedRun`: replace the function with:

```ts
function hasStartedRun(
  store: OrchestrationOwnerHost,
  sessionRef: SessionRef,
  evidence: readonly OrchestrationEvidenceRecord[],
): boolean {
  return (
    store.transcriptFor(sessionRef).some(isWorkerResponse) ||
    evidence.some((record) => record.source === "worker-reported" || record.source === "command")
  );
}
```

- [x] 2.2 `toOrchestrationStatus`: add a fourth parameter `evidence: readonly OrchestrationEvidenceRecord[] = []` after `store`, and change the call inside it to `hasStartedRun(store, sessionRef, evidence)`. Keep the existing comment above that call. Do not change the call in `createChildThreadRecord`; a new child has no worker evidence.
- [x] 2.3 `projectOrchestrationChild`: pass `child.evidence` as the fourth argument of `toOrchestrationStatus`. Replace the `supervisionLoop:` line of the returned object with:

```ts
    supervisionLoop: session?.archivedAt
      ? stopSupervisionLoop(child.supervisionLoop, status, nowIso, "Child thread archived.")
      : projectSupervisionLoop(child.supervisionLoop, status, nowIso),
```

- [x] 2.4 Add this function directly above `advanceSupervisionLoop`:

```ts
function stopSupervisionLoop(
  loop: OrchestrationSupervisionLoop | undefined,
  status: OrchestrationChildThreadStatus,
  nowIso: string,
  reason: string,
): OrchestrationSupervisionLoop {
  if (loop?.status === "stopped") return loop;
  const existing = loop ?? createSupervisionLoop(status, nowIso);
  return {
    ...existing,
    status: "stopped",
    gate: "stop",
    lastCheckedAt: nowIso,
    nextRunAt: undefined,
    reason,
    lastChildStatus: status,
    stoppedAt: nowIso,
  };
}
```

- [x] 2.5 `busyChildReason`: change the signature to `busyChildReason(store: OrchestrationOwnerHost, child: OrchestrationChildThread): string | undefined`. Its first line becomes `const ref = childSessionRef(child);`. Pass `child.evidence` as the fourth argument of `toOrchestrationStatus`. Keep the rest of its body and its doc comment. In `archiveIdleChild`, change the call to `busyChildReason(store, child)`.
- [x] 2.6 Run `pnpm exec prettier --write apps/desktop/electron/orchestration/app-store-orchestration.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts`.

## 3. Checks

- [x] 3.1 Run each scenario's `Verified by` command from `specs/child-restart-status/spec.md`, from the worktree root. All five exit 0.
- [x] 3.2 Run the neighbouring suites: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts apps/desktop/tests/unit/archived-thread-delivery.spec.ts apps/desktop/tests/unit/child-completion-notice.spec.ts apps/desktop/tests/unit/list-threads-all-projects.spec.ts apps/desktop/tests/unit/orchestration-evidence.spec.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts`. All pass (31 tests).
- [x] 3.3 Run `pnpm exec eslint --max-warnings 0 apps/desktop/electron/orchestration/app-store-orchestration.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts` and `pnpm --dir apps/desktop exec tsc --noEmit -p tsconfig.json`. Both exit 0.
- [x] 3.4 Commit the change folder, the test and the source change, push, and open the draft pull request with `--base jk`.

## Review fix round 1

- [x] R1.1 Rule 3 (a check misses a failure the review bar covers). The scenario "Startup settles loops saved as monitoring" requires archived loops to have no next run. `nextSupervisionRunAt` skips stopped loops, and the test checks only `status` on the archived loops. So a `stopSupervisionLoop` that keeps the old `nextRunAt` passes the test. Test-only fix; no source change and no contract change.
  - File: `apps/desktop/tests/unit/orchestration-restart-status.spec.ts`, test "no supervision loop ticks for finished or archived children after a restart".
  - Replace these two lines:

    ```ts
      expect(loops["archived-done"]).toMatchObject({ status: "stopped" });
      expect(loops["archived-fresh"]).toMatchObject({ status: "stopped" });
    ```

    with:

    ```ts
      for (const id of ["archived-done", "archived-fresh"]) {
        expect(loops[id]).toMatchObject({ status: "stopped", gate: "stop" });
        expect(loops[id]?.nextRunAt).toBeUndefined();
      }
    ```

  - Change nothing else in the file. The result is already Prettier- and ESLint-clean (the designer checked).
  - Why it fails before the fix: with `nextRunAt: undefined` removed from `stopSupervisionLoop` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`, the stopped loops keep the overdue `2026-12-01T00:00:00.000Z`, and the new `toBeUndefined` fails. The designer ran this in a scratch copy: current test with the mutant exits 0, new test with the mutant exits 1, new test with the real code exits 0, new test on the code before this change exits 1.
  - Check: run the scenario's `Verified by` command (`pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "no supervision loop ticks for finished or archived children after a restart"`), then the suite command from task 3.2 (31 tests pass). Commit with a message that names the review fix, and push.
