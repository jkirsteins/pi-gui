import {
  BUNDLED_CLAUDE_BRIDGE_NAME,
  bundledClaudeBridge,
  type BuiltinExtension,
} from "@pi-gui/pi-sdk-driver";
import {
  LIFECYCLE_BUILTIN_NAME,
  ORCHESTRATION_BUILTIN_NAME,
  SCHEDULED_TASKS_BUILTIN_NAME,
  WORKFLOWS_BUILTIN_NAME,
  type RuntimeStaticConfig,
} from "./runtime-config";

/** Names and paths of the built-ins, without loading any of their code. */
export function builtinIdentities(
  config: Pick<RuntimeStaticConfig, "claudeBridgeBundled">,
): readonly Pick<BuiltinExtension, "name" | "extensionPath">[] {
  return [
    { name: ORCHESTRATION_BUILTIN_NAME },
    { name: SCHEDULED_TASKS_BUILTIN_NAME },
    { name: WORKFLOWS_BUILTIN_NAME },
    { name: LIFECYCLE_BUILTIN_NAME },
    ...(config.claudeBridgeBundled
      ? [
          {
            name: BUNDLED_CLAUDE_BRIDGE_NAME,
            extensionPath: bundledClaudeBridge().extensionPath,
          },
        ]
      : []),
  ];
}
