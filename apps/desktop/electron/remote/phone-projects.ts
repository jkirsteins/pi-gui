import type {
  Message,
  Script,
  ScriptGroup,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState, RemoveWorktreeInput } from "../../contracts/desktop-state";
import type { LeadDecisionType, LeadDecisionValue } from "../../contracts/lead-decisions";
import type { ProjectScriptCatalog } from "../../contracts/project-runs";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { linkedWorktreeOf } from "../../contracts/workspace-roots";
import { expectPhoneProjectCommand } from "../ipc/request-validation";
import { MAX_COMMAND_ID_CHARS, commandResult } from "./phone-commands";
import { cutChars } from "./phone-questions";

export interface PhoneProjectHost {
  snapshot(): DesktopAppState;
  /** Runs a store action like a window request: in the window action queue, with no window's view, inside an action error scope. */
  runAction(action: () => Promise<DesktopAppState>): Promise<DesktopAppState>;
  renameWorkspace(workspaceId: string, displayName: string): Promise<DesktopAppState>;
  hideWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  detectWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  removeWorkspace(workspaceId: string): Promise<DesktopAppState>;
  removeWorktree(input: RemoveWorktreeInput): Promise<DesktopAppState>;
  listProjectScripts(workspaceId: string): Promise<ProjectScriptCatalog>;
  /** Sets a project's default for one lead decision type, like the Settings page. */
  setLeadDecisionDefault(
    workspaceId: string,
    type: LeadDecisionType,
    value: LeadDecisionValue,
  ): Promise<DesktopAppState>;
  /** Starts a script like the Run menu and returns the new run's id. */
  startScriptRun(workspaceId: string, scriptId: string): Promise<string>;
  stopScriptRun(runId: string): Promise<unknown>;
}

const SCRIPTS_BUDGET_BYTES = 32768;
const NAME_MAX_CHARS = 120;
const COMMAND_MAX_CHARS = 200;
const NOT_PRIMARY = "Scripts can only run in a project folder";

const failed = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** Checks one `project_command` like the matching window request, then runs the sidebar's action. */
export function handlePhoneProjectCommand(
  raw: unknown,
  host: PhoneProjectHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  let command: ReturnType<typeof expectPhoneProjectCommand>;
  try {
    command = expectPhoneProjectCommand(raw);
  } catch (error) {
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid command");
  }
  const state = host.snapshot();
  const { project, action } = command;
  const folder = buildThreadSidebarModel(state).folders.find((entry) => entry.id === project);
  if (!folder) return commandResult(id, "Unknown project");

  const answer = (run: () => Promise<DesktopAppState>): Promise<Message> =>
    host.runAction(run).then(
      (next) => commandResult(id, next.actionError),
      (error: unknown) => commandResult(id, failed(error, "The action failed.")),
    );

  switch (action.type) {
    case "rename":
      return answer(() => host.renameWorkspace(project, action.content.name));
    case "hide_icon":
      return answer(() => host.hideWorkspaceIcon(project));
    case "detect_icon":
      return answer(() => host.detectWorkspaceIcon(project));
    case "remove":
      return answer(() => host.removeWorkspace(project));
    case "remove_worktree": {
      const worktree = linkedWorktreeOf(state, project);
      if (!worktree) return commandResult(id, "This project has no worktree to remove");
      return answer(() =>
        host.removeWorktree({
          workspaceId: worktree.rootWorkspaceId || project,
          worktreeId: worktree.id,
        }),
      );
    }
    case "set_decision_default":
      return answer(() =>
        host.setLeadDecisionDefault(
          project,
          action.content.decision_type as LeadDecisionType,
          action.content.value as LeadDecisionValue,
        ),
      );
    case "run_script": {
      if (folder.kind !== "primary") return commandResult(id, NOT_PRIMARY);
      return Promise.resolve()
        .then(() => host.startScriptRun(project, action.content.script))
        .then(
          (run) => commandResult(id, undefined, { run }),
          (error: unknown) => commandResult(id, failed(error, "The script did not start.")),
        );
    }
    case "stop_run": {
      if (folder.kind !== "primary") return commandResult(id, NOT_PRIMARY);
      const run = action.content.run;
      if (!state.scriptRuns.some((record) => record.id === run && record.workspaceId === project)) {
        return commandResult(id, "Unknown run");
      }
      return Promise.resolve()
        .then(() => host.stopScriptRun(run))
        .then(
          () => commandResult(id),
          (error: unknown) => commandResult(id, failed(error, "The run did not stop.")),
        );
    }
  }
}

const scriptsMessage = (content: Extract<Message, { type: "scripts" }>["content"]): Message => ({
  type: "scripts",
  content,
});

const bytesOf = (message: Message) => Buffer.byteLength(JSON.stringify(message), "utf8");

/** Answers one `scripts_request` with the Run menu's script list. */
export function handlePhoneScriptsRequest(
  raw: unknown,
  host: PhoneProjectHost,
): Promise<Message> | undefined {
  const project = (raw as { project?: unknown } | null | undefined)?.project;
  if (typeof project !== "string" || project === "") return undefined;
  const state = host.snapshot();
  const folder = buildThreadSidebarModel(state).folders.find((entry) => entry.id === project);
  if (!folder)
    return Promise.resolve(scriptsMessage({ project, folder: "", error: "Unknown project" }));
  if (folder.kind !== "primary") {
    return Promise.resolve(scriptsMessage({ project, folder: "", error: NOT_PRIMARY }));
  }
  return host.listProjectScripts(project).then(
    (catalog) => {
      const running = new Map(
        state.scriptRuns
          .filter((run) => run.workspaceId === project && run.state === "running")
          .map((run) => [run.scriptId, run.id] as const),
      );
      const groups: ScriptGroup[] = [];
      const content = (): Extract<Message, { type: "scripts" }>["content"] => ({
        project,
        folder: catalog.folderName,
        ...(catalog.branchLabel ? { branch: catalog.branchLabel } : {}),
        ...(groups.length > 0 ? { groups } : {}),
      });
      let full = false;
      for (const group of catalog.groups) {
        if (full) break;
        const kept: Script[] = [];
        const entry: ScriptGroup = {
          label: cutChars(group.label, NAME_MAX_CHARS),
          scripts: kept,
        };
        groups.push(entry);
        for (const script of group.scripts) {
          const run = running.get(script.id);
          kept.push({
            id: script.id,
            name: cutChars(script.name, NAME_MAX_CHARS),
            command: cutChars(script.displayCommand, COMMAND_MAX_CHARS),
            ...(run ? { run } : {}),
          });
          if (bytesOf(scriptsMessage(content())) > SCRIPTS_BUDGET_BYTES) {
            kept.pop();
            full = true;
            break;
          }
        }
        if (kept.length === 0) groups.pop();
      }
      return scriptsMessage(content());
    },
    (error: unknown) =>
      scriptsMessage({
        project,
        folder: "",
        error: cutChars(failed(error, "The scripts could not be listed."), 1000),
      }),
  );
}
