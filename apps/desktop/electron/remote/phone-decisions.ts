import type {
  DecisionRow,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { hasDecisionsControl } from "../../contracts/decisions-control";
import { resolveDecisions } from "../../contracts/lead-decisions";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { findSessionByKey, SUBTHREAD_CARDS_SINCE_VERSION } from "./phone-projection";

function rowsOf(rows: ReturnType<typeof resolveDecisions>, version: number): DecisionRow[] {
  return rows
    .filter((row) => row.type !== "subthread_card" || version >= SUBTHREAD_CARDS_SINCE_VERSION)
    .map((row) => ({
      decision_type: row.type as DecisionRow["decision_type"],
      label: row.label,
      value: row.value as DecisionRow["value"],
      ...(row.pinned ? { pinned: true } : {}),
    }));
}

/** A thread's decision settings, for a thread that has a Decisions control; otherwise nothing. */
export function threadDecisionsMessage(
  state: DesktopAppState,
  raw: unknown,
  version: number,
): Extract<Message, { type: "thread_decisions" }> | undefined {
  const thread = (raw as { thread?: unknown } | null | undefined)?.thread;
  if (typeof thread !== "string") return undefined;
  const found = findSessionByKey(state, thread);
  if (!found || !hasDecisionsControl(state, found.ref)) return undefined;
  const workspace = state.workspaces.find((entry) => entry.id === found.ref.workspaceId);
  return {
    type: "thread_decisions",
    content: {
      thread,
      rows: rowsOf(
        resolveDecisions(state.leadDecisions, {
          rootWorkspaceId: workspace?.rootWorkspaceId ?? found.ref.workspaceId,
          sessionKey: thread,
        }),
        version,
      ),
    },
  };
}

/** A project's decision defaults; nothing for an unknown project. */
export function projectDecisionsMessage(
  state: DesktopAppState,
  raw: unknown,
  version: number,
): Extract<Message, { type: "project_decisions" }> | undefined {
  const project = (raw as { project?: unknown } | null | undefined)?.project;
  if (typeof project !== "string") return undefined;
  if (!buildThreadSidebarModel(state).folders.some((folder) => folder.id === project))
    return undefined;
  return {
    type: "project_decisions",
    content: {
      project,
      rows: rowsOf(resolveDecisions(state.leadDecisions, { rootWorkspaceId: project }), version),
    },
  };
}
