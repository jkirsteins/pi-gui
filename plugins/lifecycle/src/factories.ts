import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createLifecycle } from "../extensions/lifecycle.ts";
import type { Tools } from "../src/exec.ts";
import usageWarning from "../extensions/usage-warning.ts";

/** The lifecycle's two extension factories, with the plugin's prompts and roles table read from `root`. */
export function lifecycleFactories(
  root: string,
  tools?: Tools,
): {
  lifecycle: (pi: ExtensionAPI) => void;
  usageWarning: (pi: ExtensionAPI) => void;
} {
  return { lifecycle: createLifecycle(root, { tools }), usageWarning };
}
