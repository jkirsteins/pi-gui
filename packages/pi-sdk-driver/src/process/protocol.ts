import type { SessionDriverEvent } from "@pi-gui/session-driver";

/** Bump when a message shape changes; main refuses a runtime that announces another version. */
export const PROTOCOL_VERSION = 1;

export interface WireError {
  name: string;
  message: string;
  code?: string;
  details?: unknown;
}

export type MainToRuntime =
  | { kind: "request"; id: number; method: string; params: unknown[] }
  | { kind: "cancelRequest"; id: number }
  | { kind: "response"; id: number; ok: true; value: unknown }
  | { kind: "response"; id: number; ok: false; error: WireError }
  | { kind: "eventAck"; seq: number }
  | { kind: "ping"; n: number }
  | { kind: "config"; config: RuntimeConfigUpdate }
  | { kind: "shutdown" };

export type RuntimeToMain =
  | { kind: "ready"; protocolVersion: number; pid: number }
  | { kind: "response"; id: number; ok: true; value: unknown }
  | { kind: "response"; id: number; ok: false; error: WireError }
  | { kind: "call"; id: number; method: string; params: unknown[]; wantsResponse?: boolean }
  | { kind: "cancel"; id: number }
  /** `subscription` is the key the session was watched under; a session switched in place keeps it. */
  | { kind: "event"; seq: number; event: SessionDriverEvent; subscription: string }
  | { kind: "pong"; n: number };

/** Values main owns and the driver reads synchronously while a session loads. */
export interface RuntimeConfigUpdate {
  disabledBuiltins?: readonly string[];
  /** The API keys of the app's secure storage, by provider id. A push carries the full map. */
  providerApiKeys?: Readonly<Record<string, string>>;
  /** Whether the installed Claude Code can serve the bridge's models. */
  claudeCodeReady?: boolean;
  bundledMcpServers?: readonly {
    readonly name: string;
    readonly config: unknown;
    readonly scope?: string;
  }[];
  /** Raised each time main's MCP hub is lost; sessions then drop its addresses. */
  sharedMcpLostGeneration?: number;
  extensionFlagValues?: Readonly<Record<string, Readonly<Record<string, boolean | string>>>>;
}

/** The two operations a message channel to one runtime process needs. */
export interface RuntimePort {
  postMessage(message: unknown): void;
  onMessage(handler: (message: unknown) => void): void;
}

/** Main's handle on one runtime process: its channel plus lifetime. */
export interface RuntimeProcessHandle extends RuntimePort {
  readonly pid: number | undefined;
  onExit(handler: (info: { code: number | null; signal: string | null }) => void): void;
  kill(signal?: "SIGKILL" | "SIGTERM"): void;
}

export const SESSION_METHODS = [
  "createSession",
  "validateForkSession",
  "forkSession",
  "openSession",
  "archiveSession",
  "archiveSessionIfIdle",
  "unarchiveSession",
  "sendUserMessage",
  "replaceQueuedMessages",
  "cancelCurrentRun",
  "requestPause",
  "resumeAfterPause",
  "appendThreadNote",
  "appendThreadNoteOnce",
  "appendQuestionRecord",
  "holdThreadMessagesForNextRun",
  "setSessionModel",
  "setSessionThinkingLevel",
  "renameSession",
  "compactSession",
  "reloadSession",
  "reloadSessionWhenIdle",
  "getSessionTree",
  "navigateSessionTree",
  "getSessionCommands",
  "respondToHostUiRequest",
  "restoreQuestions",
  "closeSession",
  "closeSessions",
  "getTranscript",
  "hasUserMessage",
  "getSessionSchemaInfo",
  "watchSession",
  "unwatchSession",
] as const;

export const WORKSPACE_METHODS = [
  "syncWorkspace",
  "renameWorkspace",
  "removeWorkspace",
  "getSessionFilePath",
] as const;

export const RUNTIME_SUPERVISOR_METHODS = [
  "getRuntimeSnapshot",
  "refreshRuntime",
  "login",
  "logout",
  "setProviderApiKey",
  "listCustomProviders",
  "setCustomProvider",
  "deleteCustomProvider",
  "setDefaultModel",
  "setProjectDefaultModel",
  "setDefaultThinkingLevel",
  "setProjectDefaultThinkingLevel",
  "setEnableSkillCommands",
  "getCodemodeAlwaysOn",
  "setCodemodeAlwaysOn",
  "listMcpServers",
  "listMcpOAuthServers",
  "runMcpCli",
  "addMcpServer",
  "removeMcpServer",
  "setMcpServerEnabled",
  "setScopedModelPatterns",
  "setProjectScopedModelPatterns",
  "scopeModels",
  "getGlobalModelSettings",
  "getCurrentModelSettings",
  "setSkillEnabled",
  "setExtensionEnabled",
] as const;

export const VIEW_METHODS = [
  "views.activate",
  "views.connect",
  "views.receive",
  "views.close",
  "views.dispose",
] as const;

export type SessionMethod = (typeof SESSION_METHODS)[number];
export type WorkspaceMethod = (typeof WORKSPACE_METHODS)[number];
export type RuntimeSupervisorMethod = (typeof RUNTIME_SUPERVISOR_METHODS)[number];

/** Workspace runtime requests carry `rs.` in front of the supervisor method. */
export function runtimeSupervisorMethod(name: RuntimeSupervisorMethod): string {
  return `rs.${name}`;
}

const REQUEST_METHODS: ReadonlySet<string> = new Set<string>([
  ...SESSION_METHODS,
  ...WORKSPACE_METHODS,
  ...VIEW_METHODS,
  ...RUNTIME_SUPERVISOR_METHODS.map(runtimeSupervisorMethod),
]);

export function isRuntimeMethod(method: string): boolean {
  return REQUEST_METHODS.has(method);
}

export class RuntimeExitedError extends Error {
  readonly code = "RUNTIME_EXITED";
  constructor(message = "The pi runtime process exited") {
    super(message);
    this.name = "RuntimeExitedError";
  }
}

export function encodeError(error: unknown): WireError {
  if (error instanceof Error) {
    const withExtras = error as Error & { code?: unknown; details?: unknown; holder?: unknown };
    const wire: WireError = { name: error.name, message: error.message };
    if (typeof withExtras.code === "string") wire.code = withExtras.code;
    if (withExtras.details !== undefined) wire.details = withExtras.details;
    else if (withExtras.holder !== undefined) wire.details = { holder: withExtras.holder };
    return wire;
  }
  return { name: "Error", message: String(error) };
}

export function decodeError(wire: WireError): Error {
  const error = new Error(wire.message) as Error & { code?: string; details?: unknown };
  error.name = wire.name;
  if (wire.code !== undefined) error.code = wire.code;
  if (wire.details !== undefined) {
    error.details = wire.details;
    const holder = (wire.details as { holder?: unknown } | null)?.holder;
    if (holder !== undefined) (error as { holder?: unknown }).holder = holder;
  }
  return error;
}

/** Marks a function or signal that was left behind in the sending process. */
export interface WireFunction {
  readonly __fn: number;
}
export interface WireSignal {
  readonly __signal: number;
  /** The signal was already aborted when the request was sent. */
  readonly aborted?: boolean;
}

export function isWireFunction(value: unknown): value is WireFunction {
  return (
    typeof value === "object" && value !== null && typeof (value as WireFunction).__fn === "number"
  );
}
export function isWireSignal(value: unknown): value is WireSignal {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as WireSignal).__signal === "number"
  );
}

export function sessionKeyOf(ref: { workspaceId: string; sessionId: string }): string {
  return `${ref.workspaceId}::${ref.sessionId}`;
}

/** Adapter for Node's `child_process.fork` IPC channel (advanced serialization). */
export function nodeChildPort(child: {
  send(message: unknown): boolean;
  on(event: "message", handler: (message: unknown) => void): unknown;
}): RuntimePort {
  return {
    postMessage: (message) => {
      child.send(message);
    },
    onMessage: (handler) => {
      child.on("message", handler);
    },
  };
}

/** Adapter for the child's side of Node's IPC channel. */
export function nodeParentPort(proc: NodeJS.Process): RuntimePort {
  return {
    postMessage: (message) => {
      proc.send?.(message);
    },
    onMessage: (handler) => {
      proc.on("message", handler);
    },
  };
}

/** Adapter for Electron's `process.parentPort` inside a utility process. */
export function electronParentPort(port: {
  postMessage(message: unknown): void;
  on(event: "message", handler: (event: { data: unknown }) => void): unknown;
}): RuntimePort {
  return {
    postMessage: (message) => port.postMessage(message),
    onMessage: (handler) => {
      port.on("message", (event) => handler(event.data));
    },
  };
}
