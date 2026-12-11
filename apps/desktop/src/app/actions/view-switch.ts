import { useMemo } from "react";
import type { AppView, DesktopAppState } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { ACTIVE_VIEW_KEY } from "./action-keys";
import { activeViewPatch } from "./state-patches";
import { logUnexpectedActionError, type RunStateAction } from "./use-desktop-actions";

export type SwitchView = (view: AppView) => void;

export function createViewSwitch(deps: {
  readonly runStateAction: RunStateAction;
  readonly setActiveView: (view: AppView) => Promise<DesktopAppState>;
}): SwitchView {
  let newest: { readonly view: AppView } | undefined;
  return (view) => {
    if (newest?.view === view) {
      return;
    }
    const mine = { view };
    newest = mine;
    deps
      .runStateAction({
        key: ACTIVE_VIEW_KEY,
        label: "",
        replacePending: true,
        optimistic: activeViewPatch(view),
        run: () => deps.setActiveView(view),
      })
      .then(() => {
        if (newest === mine) {
          newest = undefined;
        }
      })
      .catch(logUnexpectedActionError);
  };
}

export function useViewSwitch(
  api: PiDesktopApi | undefined,
  runStateAction: RunStateAction,
): SwitchView {
  return useMemo(
    () =>
      api
        ? createViewSwitch({ runStateAction, setActiveView: (view) => api.setActiveView(view) })
        : () => undefined,
    [api, runStateAction],
  );
}
