import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState, TranscriptMessage } from "../../contracts/desktop-state";
import { taskLeadOf } from "../../contracts/task-threads";
import { threadIntentOf, type IntentOfThread } from "../../contracts/thread-intent";

export interface ThreadIntentIo {
  transcript(ref: SessionRef): Promise<readonly TranscriptMessage[] | undefined>;
  /** undefined when the folder has no lifecycle task state. */
  taskState(workspacePath: string): { readonly understanding?: string } | undefined;
}

/** The thread's intent from the lifecycle task state and the transcript only; no model is called. */
export async function readThreadIntent(
  state: Pick<DesktopAppState, "workspaces" | "childThreadLinks">,
  ref: SessionRef,
  io: ThreadIntentIo,
): Promise<IntentOfThread> {
  const listed = state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.some((session) => session.id === ref.sessionId);
  if (!listed) return { kind: "empty" };
  const lead = taskLeadOf(state, ref);
  const leadWorkspace =
    lead && state.workspaces.find((workspace) => workspace.id === lead.workspaceId);
  const task = leadWorkspace ? io.taskState(leadWorkspace.path) : undefined;
  const source = lead && task ? lead : ref;
  const transcript = await io.transcript(source);
  const first = transcript?.find((item) => item.kind === "message" && item.role === "user");
  return threadIntentOf({
    inTask: task !== undefined,
    understanding: task?.understanding,
    firstMessage: first?.kind === "message" ? first.text : undefined,
  });
}
