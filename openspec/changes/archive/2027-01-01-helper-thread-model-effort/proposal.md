## Why

A task lead cannot set the effort or the model of a helper thread, even when the user asks for it. `create_child_thread` takes only a prompt. A helper always starts on the user's defaults.

The user asked: "Why can't leads set helper effort even when explicitly asked to?" and, about the model, "why is it not possible in the first place and is that justified?". It is not justified: the app already starts New thread on a chosen model and effort.

The user wants to accept such a choice first: "Is it fragile or is it easy to gate my acceptance?", "Card for effort too" and "Card means piping through the lead decision setting and it can decide for us ?".

## What Changes

- `create_child_thread` gets three optional parameters: `model`, `effort` and `lead_decisions`.
- A lead in a task worktree can give a helper a model, an effort, or both. They apply from the helper's first run. The helper's pickers show them.
- The setting "Worker model switch" decides who accepts the choice:
  - Ask me: the user gets one confirm card that names what the lead asked for. Only a yes creates the thread.
  - Lead decides: there is no card. The lead gives why, cost and impact, and the thread shows a "Decided by the lead" entry.
- A bad model or effort is refused before any card.
- A call with a worker `Role:` header and a model or an effort is refused. So is such a call from any thread that is not a task lead. No call ignores the settings without saying so.
- The subtitle of "Worker model switch" in Settings also names helpers and effort.
- The lead's instructions say to set a model or an effort for a helper only when the user asks.
- A thread that starts on a model from a provider that an extension registers late now keeps its effort. Today it starts at effort `off`. This also fixes New thread.

Not changing: helpers that already run, the worker rules, `roles.json`, the default model and effort, and what a helper may do. There is no new setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-workers`: a lead can start a helper on a chosen model and effort, after the user or the lead accepts it.
- `lead-decisions`: the subtitle of `worker_model` also covers helpers and effort.
- `role-instructions`: the lead is told when to set a helper's model or effort.

## Impact

- `apps/desktop/electron/orchestration/orchestration-runtime.ts` and `app-store-orchestration.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/contracts/lead-decisions.ts`.
- `plugins/lifecycle/extensions/lifecycle.ts` and `plugins/lifecycle/prompts/lead.md`.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: one fix in `createSession`.
- There is no backlog task.
