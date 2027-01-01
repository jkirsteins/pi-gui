import type { DesktopAppState } from "../../contracts/desktop-state";
import { taskReportSummary, taskReportText, type TaskReport } from "../../contracts/task-report";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import type {
  ArchivedTask,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";

/** The most archived threads one list holds. */
const MOST = 100;

/**
 * The phone's archive: the threads of the desktop's own Archived section that the user started,
 * newest first, each with its closing report when the desktop wrote one. It holds no transcript.
 */
export function archiveListMessage(
  state: DesktopAppState,
  reports: readonly TaskReport[],
): Extract<Message, { type: "archive_list" }> {
  const model = buildThreadSidebarModel(state);
  const projectOf = new Map(model.folders.map((folder) => [folder.id, folder.name]));
  const epicOf = new Map<string, string>(
    state.workflows.flatMap((workflow) =>
      workflow.nodes.flatMap((node) =>
        node.lead
          ? [
              [
                `${node.lead.workspaceId}:${node.lead.sessionId}`,
                `${workflow.parentTask}: ${workflow.parentTitle}`,
              ] as const,
            ]
          : [],
      ),
    ),
  );
  const reportOf = new Map(
    reports.map((report) => [`${report.workspaceId}:${report.sessionId}`, report]),
  );
  // A thread that another thread started is not one the user started.
  const started = new Set(
    state.childThreadLinks.map((link) => `${link.childWorkspaceId}:${link.childSessionId}`),
  );
  const tasks = model.archivedThreads
    .filter(
      (entry) =>
        entry.session.archivedAt && !started.has(`${entry.workspaceId}:${entry.session.id}`),
    )
    .sort((left, right) => right.session.archivedAt!.localeCompare(left.session.archivedAt!))
    .slice(0, MOST)
    .map((entry): ArchivedTask => {
      const thread = `${entry.workspaceId}:${entry.session.id}`;
      const report = reportOf.get(thread);
      const epic = epicOf.get(thread);
      return {
        thread,
        title: entry.session.title,
        project: projectOf.get(entry.folderId) ?? "",
        ...(epic ? { epic } : {}),
        archived_at: entry.session.archivedAt!,
        ...(report
          ? {
              summary: taskReportSummary(report),
              // The note's list marks are for the transcript; the phone draws its own rows.
              report: taskReportText(report)
                .split("\n")
                .map((line) => line.replace(/^- /, "")),
            }
          : {}),
        ...(report?.cleanup ? { cleanup: report.cleanup } : {}),
      };
    });
  return { type: "archive_list", content: tasks.length > 0 ? { tasks } : {} };
}
