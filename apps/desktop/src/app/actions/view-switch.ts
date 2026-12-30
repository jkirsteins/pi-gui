import { useMemo } from "react";
import type {
  AppView,
  DesktopAppState,
  WorkspaceSessionTarget,
} from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { windowCore } from "../../../contracts/client-core";
import { ACTIVE_VIEW_KEY } from "./action-keys";
import { activeViewPatch, selectThreadPatch, selectWorkspacePatch } from "./state-patches";
import { logUnexpectedActionError, type RunStateAction } from "./use-desktop-actions";

export type SwitchView = (view: AppView) => void;

export interface Navigation {
  readonly switchView: SwitchView;
  readonly selectThread: (target: WorkspaceSessionTarget) => void;
  readonly selectWorkspace: (workspaceId: string) => void;
}

export function createNavigation(deps: {
  readonly runStateAction: RunStateAction;
  readonly setActiveView: (view: AppView) => Promise<DesktopAppState>;
  readonly selectSession: (target: WorkspaceSessionTarget) => Promise<DesktopAppState>;
  readonly selectWorkspace: (workspaceId: string) => Promise<DesktopAppState>;
}): Navigation {
  let newest: { readonly id: string } | undefined;
  const navigate = (
    id: string,
    optimistic: Parameters<RunStateAction>[0]["optimistic"],
    run: () => Promise<DesktopAppState>,
  ) => {
    if (newest?.id === id) {
      return;
    }
    const mine = { id };
    newest = mine;
    deps
      .runStateAction({ key: ACTIVE_VIEW_KEY, label: "", replacePending: true, optimistic, run })
      .then(() => {
        if (newest === mine) {
          newest = undefined;
        }
      })
      .catch(logUnexpectedActionError);
  };
  return {
    switchView: (view) =>
      navigate(`view:${view}`, activeViewPatch(view), () => deps.setActiveView(view)),
    selectThread: (target) =>
      navigate(`thread:${target.workspaceId}:${target.sessionId}`, selectThreadPatch(target), () =>
        deps.selectSession(target).then((state) => {
          windowCore.draftOpenAnswered(target, state);
          return state;
        }),
      ),
    selectWorkspace: (workspaceId) =>
      navigate(`workspace:${workspaceId}`, selectWorkspacePatch(workspaceId), () =>
        deps.selectWorkspace(workspaceId),
      ),
  };
}

const noopNavigation: Navigation = {
  switchView: () => undefined,
  selectThread: () => undefined,
  selectWorkspace: () => undefined,
};

export function useNavigation(
  api: PiDesktopApi | undefined,
  runStateAction: RunStateAction,
): Navigation {
  return useMemo(
    () =>
      api
        ? createNavigation({
            runStateAction,
            setActiveView: (view) => api.setActiveView(view),
            selectSession: (target) => api.selectSession(target),
            selectWorkspace: (workspaceId) => api.selectWorkspace(workspaceId),
          })
        : noopNavigation,
    [api, runStateAction],
  );
}
