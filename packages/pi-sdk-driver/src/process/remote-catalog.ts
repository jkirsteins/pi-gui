import type { SessionFileCatalogStorage } from "@pi-gui/catalogs";

const GROUPED = {
  workspaces: ["listWorkspaces", "getWorkspace", "upsertWorkspace", "deleteWorkspace"],
  sessions: [
    "listSessions",
    "getSession",
    "upsertSession",
    "setStoppedReplyId",
    "setQuestionOpen",
    "archiveSessionUnlessStopped",
    "deleteSession",
  ],
  worktrees: [
    "listWorktrees",
    "getWorktree",
    "upsertWorktree",
    "deleteWorktree",
    "replaceWorkspaceWorktrees",
  ],
} as const;

const TOP_LEVEL = [
  "getSessionFile",
  "setSessionFile",
  "deleteSessionFile",
  "replaceWorkspaceSessions",
] as const;

type Call = (method: string, params: unknown[]) => Promise<unknown>;

/** A catalog storage that sends every read and write to main, the only catalog writer. */
export function createRemoteCatalogStorage(call: Call): SessionFileCatalogStorage {
  const group = (
    name: keyof typeof GROUPED,
  ): Record<string, (...args: unknown[]) => Promise<unknown>> =>
    Object.fromEntries(
      GROUPED[name].map((method) => [
        method,
        (...args: unknown[]) => call(`catalog.${name}.${method}`, args),
      ]),
    );
  const top = Object.fromEntries(
    TOP_LEVEL.map((method) => [method, (...args: unknown[]) => call(`catalog.${method}`, args)]),
  );
  return {
    workspaces: group("workspaces"),
    sessions: group("sessions"),
    worktrees: group("worktrees"),
    ...top,
  } as unknown as SessionFileCatalogStorage;
}

/** Host handlers that answer a runtime's catalog calls from main's own store. */
export function createCatalogHostHandlers(
  storage: SessionFileCatalogStorage,
): Record<string, (params: unknown[]) => Promise<unknown>> {
  const handlers: Record<string, (params: unknown[]) => Promise<unknown>> = {};
  for (const name of Object.keys(GROUPED) as (keyof typeof GROUPED)[]) {
    const target = storage[name] as unknown as Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    >;
    for (const method of GROUPED[name]) {
      handlers[`catalog.${name}.${method}`] = (params) => target[method]!.apply(target, params);
    }
  }
  const top = storage as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const method of TOP_LEVEL) {
    handlers[`catalog.${method}`] = (params) => top[method]!.apply(top, params);
  }
  return handlers;
}
