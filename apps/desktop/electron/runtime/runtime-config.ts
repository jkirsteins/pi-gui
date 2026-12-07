export const RUNTIME_CONFIG_ENV = "PI_GUI_RUNTIME_CONFIG";
export const PROCESS_ROLE_ENV = "PI_GUI_PROCESS_ROLE";
export const START_GATE_ENV = "PI_APP_TEST_RUNTIME_START_GATE";
export const IDLE_GRACE_ENV = "PI_APP_RUNTIME_IDLE_GRACE_MS";

/** Everything a runtime process needs that main does not change while it runs. */
export interface RuntimeStaticConfig {
  readonly kind: "family" | "workspace";
  readonly label: string;
  readonly additionalSkillPaths: readonly string[];
  readonly turnCaptureTimeoutMs: number;
  readonly lifecycleRoot: string;
  readonly claudeBridgeBundled: boolean;
  /** Main's own executable: spawned tools run it as Node, as they did when pi ran in main. */
  readonly execPath: string;
  readonly testMode: boolean;
  readonly agentDir?: string;
}

export const ORCHESTRATION_BUILTIN_NAME = "pi-gui-thread-orchestration";
export const SCHEDULED_TASKS_BUILTIN_NAME = "pi-gui-scheduled-tasks";
export const LIFECYCLE_BUILTIN_NAME = "pi-gui-lifecycle";
