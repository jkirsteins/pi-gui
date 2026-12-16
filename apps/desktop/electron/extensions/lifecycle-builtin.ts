import path from "node:path";
import type { BuiltinExtension } from "@pi-gui/pi-sdk-driver";
import type { Tools } from "../../../../plugins/lifecycle/src/exec";
import { lifecycleFactories } from "../../../../plugins/lifecycle/src/factories";

/** Where the lifecycle plugin's prompts, roles table and skills live: app resources, or the source tree in dev. */
export function lifecycleRoot(options: {
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly appPath: string;
}): string {
  return options.isPackaged
    ? path.join(options.resourcesPath, "lifecycle")
    : path.resolve(options.appPath, "..", "..", "plugins", "lifecycle");
}

/** The task lifecycle as one pi-gui built-in: its tools, prompts, usage warning and bundled skills. */
export function createLifecycleBuiltin(
  root: string,
  tools?: Tools,
  checkMermaid?: (markdown: string) => Promise<string | undefined>,
): BuiltinExtension {
  const { lifecycle, usageWarning } = lifecycleFactories(root, tools, checkMermaid);
  return {
    name: "pi-gui-lifecycle",
    displayName: "Task lifecycle",
    description:
      "Task lifecycle for pi-gui: roles and models, stages, gates, an edit guard and the backlog.",
    factory: (pi) => {
      lifecycle(pi);
      usageWarning(pi);
    },
    skillPaths: [path.join(root, "skills")],
  };
}
