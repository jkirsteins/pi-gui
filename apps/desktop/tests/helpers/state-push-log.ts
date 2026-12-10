import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { Page } from "@playwright/test";
import { getDesktopState, type DesktopHarness } from "./electron-app";

export interface LoggedStatePush {
  readonly at: number;
  readonly kind: string;
  readonly seq: number;
  readonly size: number;
}

interface PushLogGlobals {
  __piStatePushLog?: LoggedStatePush[];
  __piStatePushDropNext?: boolean;
}

/** Wraps `webContents.send` of the only window to log every state push; optionally drops one. */
export async function installStatePushLog(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(({ BrowserWindow }) => {
    const g = globalThis as unknown as PushLogGlobals;
    const contents = BrowserWindow.getAllWindows()[0]!.webContents;
    g.__piStatePushLog = [];
    const original = contents.send.bind(contents) as (channel: string, ...args: unknown[]) => void;
    (contents as unknown as { send: typeof original }).send = (channel, ...args) => {
      if (channel === "pi-gui:state-changed") {
        if (g.__piStatePushDropNext) {
          g.__piStatePushDropNext = false;
          return;
        }
        const push = args[0] as { kind: string; seq: number };
        g.__piStatePushLog?.push({
          at: performance.now(),
          kind: push.kind,
          seq: push.seq,
          size: JSON.stringify(push).length,
        });
      }
      original(channel, ...args);
    };
  });
}

export async function readStatePushLog(harness: DesktopHarness): Promise<LoggedStatePush[]> {
  return harness.electronApp.evaluate(() => [
    ...((globalThis as unknown as PushLogGlobals).__piStatePushLog ?? []),
  ]);
}

export async function clearStatePushLog(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(() => {
    (globalThis as unknown as PushLogGlobals).__piStatePushLog = [];
  });
}

export async function dropNextStatePush(harness: DesktopHarness): Promise<void> {
  await harness.electronApp.evaluate(() => {
    (globalThis as unknown as PushLogGlobals).__piStatePushDropNext = true;
  });
}

/** Waits until no state push was logged for `quietMs`. */
export async function waitForQuietStatePushes(
  harness: DesktopHarness,
  quietMs = 200,
): Promise<void> {
  for (;;) {
    const before = (await readStatePushLog(harness)).length;
    await new Promise((resolve) => setTimeout(resolve, quietMs));
    if ((await readStatePushLog(harness)).length === before) {
      return;
    }
  }
}

export interface ThreadContext {
  readonly sessionRef: SessionRef;
  readonly workspace: {
    readonly workspaceId: string;
    readonly path: string;
    readonly displayName: string;
  };
  readonly title: string;
}

export async function threadContext(window: Page, title: string): Promise<ThreadContext> {
  const state = await getDesktopState(window);
  for (const workspace of state.workspaces) {
    const session = workspace.sessions.find((entry) => entry.title === title);
    if (session) {
      return {
        sessionRef: { workspaceId: workspace.id, sessionId: session.id },
        workspace: {
          workspaceId: workspace.id,
          path: workspace.path,
          displayName: workspace.name,
        },
        title,
      };
    }
  }
  throw new Error(`Thread not found: ${title}`);
}

export function threadUpdate(
  context: ThreadContext,
  update: { title?: string; status?: "idle" | "running"; preview?: string },
): Extract<SessionDriverEvent, { type: "sessionUpdated" }> {
  const timestamp = new Date().toISOString();
  const running = update.status === "running";
  return {
    type: "sessionUpdated",
    sessionRef: context.sessionRef,
    timestamp,
    ...(running ? { runId: "run-1" } : {}),
    snapshot: {
      ref: context.sessionRef,
      workspace: context.workspace,
      title: update.title ?? context.title,
      status: update.status ?? "idle",
      updatedAt: timestamp,
      preview: update.preview ?? "",
      ...(running ? { runningRunId: "run-1" } : {}),
    },
  };
}
