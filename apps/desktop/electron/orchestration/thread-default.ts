import type { SessionModelSelection } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { parseBrief, resolveRole, type RoleTable } from "../../../../plugins/lifecycle/src/roles";
import roles from "../../../../plugins/lifecycle/roles.json";
import type { WorkspaceRecord } from "../../contracts/desktop-state";
import { defaultBillingOf } from "../../contracts/model-options";
import { newThreadDefaults } from "../../contracts/new-thread";
import { isTaskWorkspace } from "../../contracts/task-threads";
import { workerRoleOfBrief } from "./worker-role";

/** What "Default" means for one thread now. */
export interface ThreadDefault {
  /** The models to try, in order; none keeps the thread's model. */
  readonly models: readonly SessionModelSelection[];
  /** Absent leaves it to the driver: what a new thread starts on. */
  readonly thinkingLevel?: string;
}

export function threadDefault(facts: {
  readonly workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform"> | undefined;
  readonly lifecycleEnabled: boolean;
  /** The brief of a child thread; undefined for a thread with no parent. */
  readonly childGoal: string | undefined;
  readonly runsWorkflow: boolean;
  readonly runtime: RuntimeSnapshot | undefined;
}): ThreadDefault {
  const { runtime, childGoal } = facts;
  const billed = ({ provider, modelId }: { provider: string; modelId: string }) => {
    const billing = defaultBillingOf(runtime, provider);
    return { provider, modelId, ...(billing ? { billing } : {}) };
  };

  if (facts.lifecycleEnabled && facts.workspace && isTaskWorkspace(facts.workspace)) {
    const role = childGoal === undefined ? "lead" : workerRoleOfBrief(childGoal);
    if (role) {
      const brief = childGoal === undefined ? undefined : parseBrief(childGoal);
      const entry = resolveRole(
        role,
        roles as RoleTable,
        brief && !("error" in brief) ? brief.effort : undefined,
      );
      return {
        models: [entry, ...(entry.fallback ? [entry.fallback] : [])].map(billed),
        thinkingLevel: role === "lead" && facts.runsWorkflow ? "high" : entry.effort,
      };
    }
  }

  const { provider, modelId, billing, thinkingLevel } = newThreadDefaults(runtime);
  return {
    models:
      provider && modelId
        ? [billing ? { provider, modelId, billing } : billed({ provider, modelId })]
        : [],
    ...(thinkingLevel ? { thinkingLevel } : {}),
  };
}
