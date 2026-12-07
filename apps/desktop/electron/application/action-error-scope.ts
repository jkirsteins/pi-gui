import { AsyncLocalStorage } from "node:async_hooks";
import type { DesktopAppState } from "../../contracts/desktop-state";

const scope = new AsyncLocalStorage<string[]>();

export function recordActionError(message: string): void {
  scope.getStore()?.push(message);
}

export async function withActionErrorScope(
  action: () => Promise<DesktopAppState>,
): Promise<DesktopAppState> {
  const errors: string[] = [];
  const state = await scope.run(errors, action);
  const actionError = errors.at(-1);
  return actionError === undefined ? state : { ...state, actionError };
}
