export const WORKSPACE_ICON_SCHEME = "pi-workspace-icon";

export function workspaceIconUrl(workspaceId: string, version: string): string {
  return `${WORKSPACE_ICON_SCHEME}://icon/${encodeURIComponent(workspaceId)}?v=${encodeURIComponent(version)}`;
}

/** The workspace id inside a `pi-workspace-icon:` URL, or undefined for any other URL. */
export function workspaceIdFromIconUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${WORKSPACE_ICON_SCHEME}:` || parsed.hostname !== "icon") {
      return undefined;
    }
    return decodeURIComponent(parsed.pathname.slice(1)) || undefined;
  } catch {
    return undefined;
  }
}

/** The version (`v` query parameter) of a `pi-workspace-icon:` URL, or undefined. */
export function iconVersionFromUrl(url: string): string | undefined {
  if (workspaceIdFromIconUrl(url) === undefined) return undefined;
  try {
    return new URL(url).searchParams.get("v") || undefined;
  } catch {
    return undefined;
  }
}
