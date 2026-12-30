import type { ExtensionFactory, LoadExtensionsResult } from "@earendil-works/pi-coding-agent";

export const TREE_SWITCH_EXTENSION = "pi-gui-tree-switch";

/** Reports each branch switch of a session. pi loads it again on every reload. */
export function createTreeSwitchExtension(onSwitch: (sessionId: string) => void): ExtensionFactory {
  return (pi) => {
    pi.on("session_tree", (_event, context) => onSwitch(context.sessionManager.getSessionId()));
  };
}

/**
 * pi loads inline extensions after file extensions and awaits each `session_tree` handler in turn.
 * A handler may start a reply, so the report has to run before all of them.
 */
export function treeSwitchFirst(result: LoadExtensionsResult): LoadExtensionsResult {
  const isReport = (extension: { readonly path: string }) =>
    extension.path === `<inline:${TREE_SWITCH_EXTENSION}>`;
  return {
    ...result,
    extensions: [
      ...result.extensions.filter(isReport),
      ...result.extensions.filter((extension) => !isReport(extension)),
    ],
  };
}
