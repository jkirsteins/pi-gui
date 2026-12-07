## Why

The task lifecycle makes every task in a task worktree write an OpenSpec change. OpenSpec specs are durable product requirements that get merged into `openspec/specs/`. Tech-debt work (fixing failing tests, speeding up suites, refactors) changes no product behaviour, so it has no requirement to record there. It only needs a plan for one task. Today that work has to invent specs, or it cannot use the lifecycle at all.

## What Changes

- A task has a kind: **Spec** (the default, today's behaviour) or **Plan**. The kind is kept in the task state, which agents cannot edit.
- The new-thread composer gets a "Spec / Plan" choice next to the model and effort chips. It is shown only for Worktree threads in projects that use OpenSpec, while the lifecycle is on. It starts on Spec every time. The choice reaches the plugin as an extension flag (`pi-gui-task-kind`), through the path the app already uses for extension flags. No new IPC call is added.
- Flags the app sets itself (`pi-gui-*`) are no longer listed in the generic Flags menu or the session flags badge, and are never remembered as a project's default flags.
- The lead gets a tool, `switch_task_kind` (`kind: "spec" | "plan"`, required `reason`), that asks the user on a confirm card to switch a task's kind in either direction. It works only before the design is approved (discuss or design). Only the user's confirmation switches the kind. Declining leaves the kind as it was. An existing task in design can switch either way, reuse its designer and go on to build: a Spec task with a change name, a draft change and a designer becomes a Plan; a Plan task with a plan written and a designer becomes a Spec and is then given a change name through `set_stage`. After a switch to Spec the plan file stays on disk, unused.
- A Plan task's contract is `plan.md` in the task folder: free-form markdown with a goal, steps, out of scope, and a `## Checks` section of `- **Verified by:** \`<command>\`` lines.
- Plan gates:
  - design -> build: the plan file exists, its Checks section has at least one check and nothing else, and nothing under `openspec/` is uncommitted. An independent check reviews the plan with a checklist for plans. The user approves on the design card, which shows the plan. Approval pins a fingerprint of the plan.
  - build -> pr: everything is pushed, every plan check passes when run now, and the plan is unchanged since approval. The independent scope check compares the diff with the plan.
  - Review is against the plan. There is no OpenSpec archive step. The implementer copies the plan into the pull request description.
- The task state shown to agents names the kind and the plan file. The lifecycle's first message in a thread names the kind.
- The role prompts (shared rules, lead, designer, implementer, reviewer, babysitter, backlog) cover both kinds. They say when Plan fits, and that agents do not push back on a Plan the user chose.

## Capabilities

### New Capabilities

- `task-kind`: the Spec/Plan kind of a task: where it is kept, how a new thread sets it, how a running task switches to Plan only with the user's confirmation, and how it is shown to agents.
- `plan-gates`: the gates, independent checks and approval of a Plan task, against its plan file instead of an OpenSpec change.
- `new-thread-task-kind`: the Spec/Plan choice in the desktop new-thread composer, and how app-owned extension flags are kept out of the Flags controls and the remembered defaults.

### Modified Capabilities

- `edit-guard`: in a Plan task the designer may also edit the plan file.
- `role-instructions`: every role's instructions cover both kinds.

## Impact

- Plugin: `plugins/lifecycle/src/{state,gates,gate-agent,guard,ask}.ts`, a new `plugins/lifecycle/src/plan.ts`, `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/prompts/{always,lead,designer,implementer,reviewer,babysitter,backlog}.md`, and tests under `plugins/lifecycle/test/`.
- Desktop: `apps/desktop/contracts/desktop-state.ts` (`WorkspaceRecord.usesOpenSpec`), `apps/desktop/electron/application/app-store-utils.ts`, `apps/desktop/electron/workspace/extension-flags.ts`, `apps/desktop/src/features/threads/{new-thread-view,extension-flags-selector}.tsx`, `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, the app wiring that passes these props, and tests under `apps/desktop/tests/`.
- No change to the preload API or the IPC channels.
- Overlaps with the change `untrack-junk-files` (another task, not merged), which renames the task folder. See design.md.
