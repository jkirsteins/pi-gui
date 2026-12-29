## Context

- `createProposeEpicPlanTool` in `apps/desktop/electron/workflows/workflow-runtime.ts` shows the plan card. On a yes it calls `deps.approve`. When that stores the workflow, the thread becomes the workflow thread. Every reply today returns `details: {}`.
- The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) owns the lead's model and effort. `applyLeadModel` sets them once, at role assignment. It keeps an effort the user picked in New thread (`pi-gui-effort-picked` holds a known effort). An untouched picker sets no flag, even when the "default reasoning effort" setting has a value.
- Both extensions load into the same pi session. pi passes every tool's result, with its `details`, to every extension's `tool_result` handler.

## Goals / Non-Goals

**Goals:** the 3 acceptance criteria of TASK-423.2. A New-thread effort pick wins. A later user change wins. A declined plan changes nothing.

**Non-Goals:** a "workflow ended" state, a "Default" picker option, any change to `plugins/lifecycle/roles.json`, and threads outside the lifecycle.

## Decisions

### 1. The lifecycle plugin raises the effort, on a marked tool result

The switch lives in the lifecycle plugin's existing `tool_result` handler. The desktop tool only marks its approved result.

Why here:
- The plugin already knows if the thread is a lifecycle lead (`place.active`, `assignment`). The desktop extension does not.
- The plugin already owns the lead's effort and the picked-effort rule (`applyLeadModel`). One place keeps one rule.
- A thread outside the lifecycle has no active place, so it keeps its effort with no extra code.

Why a `details` flag and not the reply text: text is for the model and may change. A field is a contract.

Desktop change, in `createProposeEpicPlanTool`: the final reply after `deps.approve` returned true returns `details: { workflowApproved: true }`. Every other reply keeps `details: {}`.

Plugin change, in the `pi.on("tool_result", ...)` handler, a new first branch:

```ts
if (event.toolName === "propose_epic_plan") {
  const approved = (event.details as { workflowApproved?: unknown } | undefined)?.workflowApproved === true;
  if (!approved || event.isError) return;
  place ??= await locate(ctx);
  if (!place?.active || assignment.kind !== "role" || assignment.role !== "lead") return;
  if ((EFFORTS as readonly unknown[]).includes(pi.getFlag(EFFORT_PICKED_FLAG))) return;
  pi.setThinkingLevel("high" as never);
  return;
}
```

### 2. Once, and never again

`propose_epic_plan` refuses in a thread that already runs a workflow, and the refusal has no `workflowApproved`. So the raise happens at most once per thread. The plugin sets no effort at later messages or after a restart; that rule is unchanged. pi saves the new level in the session, so a restart keeps `high` or whatever the user chose later.

### 3. No "workflow ended" state

The thread keeps `high` after the last subtask merges. By then the thread is usually idle. Epic threads are only about 2 to 3% of spend. A cleanup state would cost code for almost no saving.

### 4. Only a lifecycle lead is raised

A workflow thread outside the lifecycle (no task worktree with OpenSpec) keeps its effort, as the requirement "A lead's model and effort are set once, only in the lifecycle" says. A helper or worker is not a lead and is not raised.

## Spikes and checks

1. **The next model request in the same run uses the new level.** pi `agent-session.js` `_installAgentNextTurnRefresh` returns `thinkingLevel: this.agent.state.thinkingLevel` before each next request. `pi-agent-core` `agent-loop.js` copies it into `config.reasoning`. `setThinkingLevel` sets `agent.state.thinkingLevel` at once. So the reply after the tool result already runs at `high`. It also appends a thinking-level entry to the session, so the level survives a restart.
2. **`tool_result` reaches the plugin with `details`.** pi `agent-session.js` `_afterToolCall` calls `runner.emitToolResult` with `details: result.details`. `runner.js` `emitToolResult` runs every extension's handlers. Calls made from a codemode script also raise `tool_result` (with `parentToolCallId`).
3. **Prompt cache.** Through the claude-bridge (`pi-claude-bridge/src/index.ts`, near lines 2038 and 2102) each turn starts Claude Code with `effort` mapped from pi's thinking level (`REASONING_TO_EFFORT` in `src/cc-child.ts`). Claude Code's docs (https://code.claude.com/docs/en/prompt-caching.md, "Changing effort level") say that with an API key or a Claude subscription, changing effort keeps the cache on Opus 5.5 and Sonnet 5.5. It does not when `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` is set or the provider is Bedrock, Google Cloud or a gateway. The bridge does not set that variable. Local session logs had no thread that changed effort mid-thread, so there is no local measurement.

## Review bar

The checks prove:
- the desktop tool marks only an approved and stored plan;
- the plugin sets `high` for a lifecycle lead on a marked result, keeps a picked effort, sets nothing for an unmarked result, a non-lead or a thread outside the lifecycle, and sets nothing on later messages or after a restart.

The checks leave out (accepted risk):
- the real pi session wiring between the two extensions (Spike 2 covers it by reading pi's code);
- that the bridge sends the new effort to Claude Code, and the prompt cache (Spike 1 and 3).

## Risks / Trade-offs

- If the model has no `high` level, pi clamps the level. That is pi's normal behaviour.
- A lead raised to `high` stays there after the workflow ends (Decision 3).
