import { AsyncLocalStorage } from "node:async_hooks";
import type { DesktopAppState } from "../../contracts/desktop-state";

interface ActionErrorScope {
  readonly ownerRendererId?: number;
  readonly errors: string[];
  sendError?: string;
  open: boolean;
}

const scope = new AsyncLocalStorage<ActionErrorScope>();

/** The window whose still-running request recorded the error, if any. */
export function recordActionError(message: string): number | undefined {
  const current = scope.getStore();
  if (!current?.open) return undefined;
  current.errors.push(message);
  return current.ownerRendererId;
}

/** Why the request's composer send failed; it goes on the answer only, never into a push. */
export function recordSendError(message: string): void {
  const current = scope.getStore();
  if (current?.open) current.sendError = message;
}

export async function withActionErrorScope(
  action: () => Promise<DesktopAppState>,
  ownerRendererId?: number,
): Promise<DesktopAppState> {
  const current: ActionErrorScope = { ownerRendererId, errors: [], open: true };
  let state: DesktopAppState;
  try {
    state = await scope.run(current, action);
  } finally {
    current.open = false;
  }
  const actionError = current.errors.at(-1);
  const { sendError } = current;
  if (actionError === undefined && sendError === undefined) return state;
  return {
    ...state,
    ...(actionError === undefined ? {} : { actionError }),
    ...(sendError === undefined ? {} : { sendError }),
  };
}
