import path from "node:path";
import type { BuiltinExtension } from "@pi-gui/pi-sdk-driver";
import { BOOTSTRAP_FLAG } from "../../contracts/extension-flags";
import { PROJECT_BOOTSTRAP_BUILTIN_NAME } from "../runtime/runtime-config";
import { bootstrapInstructions } from "./project-bootstrap-prompt";

/** Where the guardrail script lives: app resources, or the source tree in dev. */
export function bootstrapRoot(options: {
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly appPath: string;
}): string {
  return options.isPackaged
    ? path.join(options.resourcesPath, "bootstrap")
    : path.resolve(options.appPath, "resources", "bootstrap");
}

/** Appends the bootstrap instructions to the system prompt of the thread New project starts. */
export function createProjectBootstrapBuiltin(root: string): BuiltinExtension {
  return {
    name: PROJECT_BOOTSTRAP_BUILTIN_NAME,
    displayName: "New project bootstrap",
    description: "Gives the thread New project starts its setup instructions",
    factory: (pi) => {
      pi.registerFlag(BOOTSTRAP_FLAG, {
        type: "boolean",
        description: "This thread bootstraps a new project.",
      });
      pi.on("before_agent_start", (event) =>
        pi.getFlag(BOOTSTRAP_FLAG) === true
          ? {
              systemPrompt: `${event.systemPrompt}\n\n${bootstrapInstructions(path.join(root, "guardrails.sh"))}`,
            }
          : undefined,
      );
    },
  };
}
