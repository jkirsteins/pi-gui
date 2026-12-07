## Why

The task lifecycle makes every task in a task worktree write an OpenSpec change. OpenSpec specs are durable product requirements that get merged into `openspec/specs/`. Tech-debt work (fixing failing tests, speeding up suites, refactors) changes no product behaviour, so it has no requirement to record there. It needs what every agent plan mode gives: explore without changing code, write a plan, let the user read and approve it, then build it.

## What Changes

- A task has a kind: **Spec** (the default, today's behaviour) or **Plan**. The kind is kept in the task state, which agents cannot edit.
- The new-thread composer gets "Spec" and "Plan" buttons next to the model and effort chips. They are shown only for Worktree threads in projects that use OpenSpec, while the lifecycle is on, and start on Spec every time. The choice reaches the plugin as the extension flag `pi-gui-task-kind`, through the path the app already uses for extension flags. No new IPC call.
- Flags the app sets itself (`pi-gui-*`) are not listed in the Flags menu or the thread's flags badge, and are never remembered as a project's default flags.
- The lead gets a tool `switch_task_kind` (`kind: "spec" | "plan"`, required `reason`) that asks the user on a confirm card to switch a task's kind either way, only in discuss or design. Only the user's confirmation switches. Declining keeps the kind. Existing tasks in design switch either way, reuse their designer and reach build; a left-over OpenSpec draft or plan file never blocks anything.
- A Plan task works like a plan mode:
  - design: the designer explores read-only and writes a free-form plan to `plan.md` in the task folder. Nothing in it is parsed.
  - design -> build: the plan file exists and is not blank, then a card "Execute this plan: <task>?" shows the whole plan. Confirming moves to build. That is the whole gate.
  - build -> pr: the work is pushed and a pull request is open. No checks from the plan, no scope check.
  - The implementer follows the plan, runs the repository's checks as always, and puts the plan in the pull request description. Review and monitor are as for any task, with no archive step.
- The task state shown to agents names the kind, and for a Plan task the plan file. The lifecycle's first message in a thread names the kind.
- The role prompts cover both kinds; the designer's Plan instructions follow established plan modes (pi, Claude Code, Codex CLI, Cline).

## Capabilities

### New Capabilities

- `task-kind`: the Spec/Plan kind of a task: where it is kept, how a new thread sets it, how the user switches it, and how it is shown to agents.
- `plan-gates`: the approval and pull request gates of a Plan task.
- `new-thread-task-kind`: the Spec/Plan choice in the new-thread composer, and keeping app-owned extension flags out of the user's flag controls and remembered defaults.

### Modified Capabilities

- `edit-guard`: in a Plan task the designer may also edit the plan file.
- `role-instructions`: every role's instructions cover both kinds.

## Impact

- Plugin: `plugins/lifecycle/src/{state,gates,guard}.ts`, `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/prompts/{always,lead,designer,implementer,reviewer,babysitter,backlog}.md`, and tests under `plugins/lifecycle/test/`.
- Desktop: `apps/desktop/contracts/desktop-state.ts` (`WorkspaceRecord.usesOpenSpec`), `apps/desktop/electron/application/app-store-utils.ts`, `apps/desktop/electron/workspace/extension-flags.ts`, `apps/desktop/src/features/threads/{new-thread-view,extension-flags-selector}.tsx`, `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, and tests under `apps/desktop/tests/`.
- No change to the preload API or the IPC channels.
- Overlaps with the change `untrack-junk-files` (another task, not merged), which renames the task folder. See design.md.
