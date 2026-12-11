import type { ThreadGrouping } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { SIDEBAR_COLLAPSED_KEY, THREAD_GROUPING_KEY, workspaceCollapseKey } from "./action-keys";
import {
  sidebarCollapsedPatch,
  threadGroupingPatch,
  workspaceCollapsedPatch,
} from "./state-patches";
import type { StateActionRequest } from "./use-desktop-actions";

// replacePending: every press applies and is sent, and only the newest one settles the key.
export function sidebarCollapsedRequest(
  api: Pick<PiDesktopApi, "setSidebarCollapsed">,
  collapsed: boolean,
): StateActionRequest {
  return {
    key: SIDEBAR_COLLAPSED_KEY,
    label: "",
    replacePending: true,
    optimistic: sidebarCollapsedPatch(collapsed),
    run: () => api.setSidebarCollapsed(collapsed),
  };
}

export function workspaceCollapsedRequest(
  api: Pick<PiDesktopApi, "setWorkspaceCollapsed">,
  workspaceId: string,
  collapsed: boolean,
): StateActionRequest {
  return {
    key: workspaceCollapseKey(workspaceId),
    label: "",
    replacePending: true,
    optimistic: workspaceCollapsedPatch(workspaceId, collapsed),
    run: () => api.setWorkspaceCollapsed(workspaceId, collapsed),
  };
}

export function threadGroupingRequest(
  api: Pick<PiDesktopApi, "setThreadGrouping">,
  grouping: ThreadGrouping,
): StateActionRequest {
  return {
    key: THREAD_GROUPING_KEY,
    label: "Changing grouping...",
    optimistic: threadGroupingPatch(grouping),
    run: () => api.setThreadGrouping(grouping),
  };
}
