## Why

In discuss, the lead only "finds out what the user wants". It tends to agree with the first idea and to carry the whole request into design. Misunderstood or oversized work is cheapest to catch before design. Also, a lead in discuss has no stage badge in the sidebar until it names the task, so a new task thread looks like a plain thread.

## What Changes

- The lead's Discuss instructions tell it to:
  - narrow the request to the real problem: the situation and the pain, one "why" when the reason is not plain, and split a request that holds several problems;
  - read the code first and look for a simpler path (an existing feature, config, no code, a smaller change), and give its recommendation as its own call;
  - cut scope to the smallest end-to-end slice, and drop anything that has not happened yet, with the trigger that would bring it back;
  - offer at most 3 rare, impactful, non-obvious concerns (a short premortem) as backlog suggestions, filed only if the user agrees;
  - ask about 5 questions at most, one at a time, each with options, a recommended option and why it matters, never about how to build it, and list the defaults it picked as Assumptions.
- The understanding summary gets a new shape: Problem, Requirements, Simpler options considered, MVP scope (with "Not changing" and the diagram), Dropped or deferred, Assumptions, Backlog suggestions, Validation. It applies to Spec and Plan tasks.
- A lead thread in discuss is tagged "[Discuss]" in front of its current title from its first run, before the task has a name. The sidebar already draws that tag as a Discuss badge.
- The app's generated title keeps a stage tag that was put in front of the "New thread" placeholder before the title landed. Today the generated title is dropped in that case.
- A late session event that still carries a plain or tagged placeholder title ("New thread" or "[Discuss] New thread") no longer replaces a title that is already resolved. Today only the plain placeholder is held back.

Not changing: the stage list, the name "discuss", the confirmation card, how `understanding` is stored, the Intent tab and the word-for-word handoff to the designer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the lead's Discuss method and the new summary shape.
- `task-stages`: a discuss lead without a task name is tagged "[Discuss]".
- `thread-auto-title`: the generated title keeps a stage tag in front of the placeholder.
- `sidebar-stage-badge`: the Discuss badge text is legible in every theme.

## Impact

- `plugins/lifecycle/prompts/lead.md` (Discuss section).
- `plugins/lifecycle/extensions/lifecycle.ts` (`nameLead`).
- `apps/desktop/electron/workspace/app-store-worktree.ts` (`generateAndApplyAutoTitle`) and `apps/desktop/electron/conversation/thread-title-constants.ts`.
- `apps/desktop/electron/conversation/app-store-session-state.ts` (`updateSessionRecord`, the guard that keeps a resolved title over a stale placeholder snapshot).
- Tests: `plugins/lifecycle/test/prompts.test.ts`, a new `plugins/lifecycle/test/discuss-title.test.ts`, `plugins/lifecycle/test/support/harness.ts`, `apps/desktop/tests/core/new-thread-auto-title.spec.ts`, `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`.
- The phone app needs no change: it turns any stage into a neutral label.
