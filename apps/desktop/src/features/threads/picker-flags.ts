import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import { EFFORT_PICKED_FLAG, MODEL_PICKED_FLAG } from "../../../contracts/extension-flags";

/** Marks the New thread pickers the user touched, the effort with its value; a default setting is not a pick. */
export function pickerFlags(picked: {
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
}): ExtensionFlagValues {
  return {
    ...(picked.modelId !== undefined ? { [MODEL_PICKED_FLAG]: true } : {}),
    ...(picked.thinkingLevel !== undefined ? { [EFFORT_PICKED_FLAG]: picked.thinkingLevel } : {}),
  };
}
