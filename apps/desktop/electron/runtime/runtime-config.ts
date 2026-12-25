import type { Tools } from "../../../../plugins/lifecycle/src/exec";

export const RUNTIME_CONFIG_ENV = "PI_GUI_RUNTIME_CONFIG";
export const PROCESS_ROLE_ENV = "PI_GUI_PROCESS_ROLE";
export const START_GATE_ENV = "PI_APP_TEST_RUNTIME_START_GATE";

/** Set by main for a runtime process only. Commands a thread runs inherit them, and so does an app such a command starts. */
export const RUNTIME_ONLY_ENV = [PROCESS_ROLE_ENV, RUNTIME_CONFIG_ENV] as const;

/** Everything a runtime process needs that main does not change while it runs. */
export interface RuntimeStaticConfig {
  readonly kind: "family" | "workspace";
  readonly label: string;
  readonly additionalSkillPaths: readonly string[];
  readonly turnCaptureTimeoutMs: number;
  readonly lifecycleRoot: string;
  readonly bootstrapRoot: string;
  readonly claudeBridgeBundled: boolean;
  /** The pinned openspec and backlog the lifecycle runs by path; absent when main found none. */
  readonly bundledTools?: Tools;
  /** Main's own executable: spawned tools run it as Node, as they did when pi ran in main. */
  readonly execPath: string;
  readonly testMode: boolean;
  readonly agentDir?: string;
}

export const ORCHESTRATION_BUILTIN_NAME = "pi-gui-thread-orchestration";
export const SCHEDULED_TASKS_BUILTIN_NAME = "pi-gui-scheduled-tasks";
export const WORKFLOWS_BUILTIN_NAME = "pi-gui-workflows";
export const LIFECYCLE_BUILTIN_NAME = "pi-gui-lifecycle";
export const PROJECT_BOOTSTRAP_BUILTIN_NAME = "pi-gui-project-bootstrap";
