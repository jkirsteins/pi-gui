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

type ThreadFacts = Parameters<typeof threadDefault>[0];
type RoleFacts = Omit<ThreadFacts, "runsWorkflow">;

/** The model a thread with a lifecycle role starts on; none without a role or a usable role model. */
export function roleStartModel(facts: RoleFacts): SessionModelSelection | undefined {
  return roleOf(facts)?.models.find((model) =>
    facts.runtime?.models.some(
      (entry) =>
        entry.available && entry.providerId === model.provider && entry.modelId === model.modelId,
    ),
  );
}

export function threadDefault(facts: {
  readonly workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform"> | undefined;
  readonly lifecycleEnabled: boolean;
  /** The brief of a child thread; undefined for a thread with no parent. */
  readonly childGoal: string | undefined;
  readonly runsWorkflow: boolean;
  readonly runtime: RuntimeSnapshot | undefined;
}): ThreadDefault {
  const role = roleOf(facts);
  if (role) {
    return {
      models: role.models,
      thinkingLevel: role.role === "lead" && facts.runsWorkflow ? "high" : role.effort,
    };
  }

  const { runtime } = facts;
  const { provider, modelId, billing, thinkingLevel } = newThreadDefaults(runtime);
  return {
    models:
      provider && modelId
        ? [billing ? { provider, modelId, billing } : billed(runtime, { provider, modelId })]
        : [],
    ...(thinkingLevel ? { thinkingLevel } : {}),
  };
}

function billed(
  runtime: RuntimeSnapshot | undefined,
  { provider, modelId }: { provider: string; modelId: string },
): SessionModelSelection {
  const billing = defaultBillingOf(runtime, provider);
  return { provider, modelId, ...(billing ? { billing } : {}) };
}

/** The thread's lifecycle role with its role table models and effort. */
export function roleOf({ workspace, lifecycleEnabled, childGoal, runtime }: RoleFacts) {
  if (!lifecycleEnabled || !workspace || !isTaskWorkspace(workspace)) return undefined;
  const role = childGoal === undefined ? "lead" : workerRoleOfBrief(childGoal);
  if (!role) return undefined;
  const brief = childGoal === undefined ? undefined : parseBrief(childGoal);
  const entry = resolveRole(
    role,
    roles as RoleTable,
    brief && !("error" in brief) ? brief.effort : undefined,
  );
  return {
    role,
    effort: entry.effort,
    models: [entry, ...(entry.fallback ? [entry.fallback] : [])].map((model) =>
      billed(runtime, model),
    ),
  };
}
