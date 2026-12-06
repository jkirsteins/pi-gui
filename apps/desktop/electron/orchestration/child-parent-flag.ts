import type { ExtensionFlagValues, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";

export const PARENT_SESSION_FLAG = "pi-gui-parent-session";
export const LIFECYCLE_BUILTIN = "pi-gui-lifecycle";

/** The flag that tells a child thread's extensions its parent. Only the lifecycle built-in registers it. */
export function parentFlag(
  parentSessionId: string,
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  return isBuiltinEnabled(LIFECYCLE_BUILTIN)
    ? { [PARENT_SESSION_FLAG]: parentSessionId }
    : undefined;
}

/** The flags for opening a session: its saved flags plus the parent flag when it is a listed child. */
export function flagsForOpening(
  ref: SessionRef,
  saved: ExtensionFlagValues | undefined,
  children: readonly Pick<
    OrchestrationChildThread,
    "childWorkspaceId" | "childSessionId" | "parentSessionId"
  >[],
  isBuiltinEnabled: (name: string) => boolean,
): ExtensionFlagValues | undefined {
  const link = children.find(
    (child) => child.childWorkspaceId === ref.workspaceId && child.childSessionId === ref.sessionId,
  );
  const extra = link ? parentFlag(link.parentSessionId, isBuiltinEnabled) : undefined;
  return extra ? { ...saved, ...extra } : saved;
}
