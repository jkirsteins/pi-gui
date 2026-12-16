import { bundledClaudeBridge, type BuiltinExtension } from "@pi-gui/pi-sdk-driver";
import { createGitForceGuardBuiltin } from "../extensions/git-force-guard";
import { createLifecycleBuiltin } from "../extensions/lifecycle-builtin";
import { createOrchestrationRuntimeExtension } from "../orchestration/orchestration-runtime";
import { createScheduledTaskRuntimeExtension } from "../scheduled-tasks/scheduled-task-runtime";
import { createWorkflowRuntimeExtension } from "../workflows/workflow-runtime";
import { checkMermaidMarkdown, mermaidProblemsText } from "./mermaid-check";
import {
  createRuntimeOrchestrationBridge,
  createRuntimeScheduledTaskBridge,
  createRuntimeWorkflowBridge,
  scheduledTaskCallerOf,
  workflowCallerOf,
  type CallMain,
  type NotifyMain,
} from "./runtime-bridges";
import {
  LIFECYCLE_BUILTIN_NAME,
  ORCHESTRATION_BUILTIN_NAME,
  SCHEDULED_TASKS_BUILTIN_NAME,
  WORKFLOWS_BUILTIN_NAME,
  type RuntimeStaticConfig,
} from "./runtime-config";

/** pi-gui's built-in extensions, built inside the runtime process from its configuration. */
export function buildRuntimeBuiltins(
  config: Pick<RuntimeStaticConfig, "claudeBridgeBundled" | "lifecycleRoot" | "bundledTools">,
  services: { readonly callMain: CallMain; readonly notifyMain: NotifyMain },
): BuiltinExtension[] {
  return [
    {
      name: ORCHESTRATION_BUILTIN_NAME,
      displayName: "Thread orchestration",
      description: "Lets pi start, read and message other pi-gui threads",
      factory: createOrchestrationRuntimeExtension(
        createRuntimeOrchestrationBridge(services.callMain, services.notifyMain),
      ),
    },
    {
      name: SCHEDULED_TASKS_BUILTIN_NAME,
      displayName: "Scheduled tasks",
      description: "Lets pi create and update local pi-gui scheduled tasks",
      factory: createScheduledTaskRuntimeExtension(
        createRuntimeScheduledTaskBridge(services.callMain),
        scheduledTaskCallerOf,
      ),
    },
    {
      name: WORKFLOWS_BUILTIN_NAME,
      displayName: "Epic workflows",
      description: "Lets pi propose running a backlog parent task as a workflow",
      factory: createWorkflowRuntimeExtension({
        callerOf: workflowCallerOf,
        ...createRuntimeWorkflowBridge(services.callMain),
      }),
    },
    {
      ...createLifecycleBuiltin(config.lifecycleRoot, config.bundledTools, async (markdown) => {
        const { problems } = await checkMermaidMarkdown(markdown);
        return problems.length ? mermaidProblemsText(problems) : undefined;
      }),
      name: LIFECYCLE_BUILTIN_NAME,
    },
    createGitForceGuardBuiltin(),
    ...(config.claudeBridgeBundled ? [bundledClaudeBridge()] : []),
  ];
}
