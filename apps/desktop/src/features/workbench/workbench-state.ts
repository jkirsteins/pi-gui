import {
  MAX_WORKBENCH_FILE_TABS,
  MAX_WORKBENCH_TOOLS,
  isPinnedTool,
  toolRefId,
  type TaskWorkbenchTemplate,
  type ToolRef,
} from "../../../contracts/workbench";
import { EMPTY_FILE_TABS, openFile, openFileAtLine } from "./file-workbench-state";

export interface WorkspaceFileReference {
  readonly workspaceId: string;
  readonly path: string;
  readonly line?: number;
  readonly endLine?: number;
}

export type WorkbenchAction =
  | { readonly type: "open-tool"; readonly tool: ToolRef }
  | { readonly type: "activate-tool"; readonly toolId: string }
  | { readonly type: "close-tool"; readonly toolId: string }
  | { readonly type: "show-chooser" }
  | { readonly type: "set-visibility"; readonly visibility: "visible" | "hidden" }
  | { readonly type: "set-files"; readonly files: TaskWorkbenchTemplate["files"] }
  | { readonly type: "set-changes"; readonly changes: TaskWorkbenchTemplate["changes"] }
  | { readonly type: "open-file"; readonly file: WorkspaceFileReference };

/** A task without a saved layout keeps the side workspace closed until the user opens it. */
export function initialWorkbenchView(workspaceId: string): TaskWorkbenchTemplate {
  return {
    visibility: "hidden",
    tools: [{ kind: "changes" }],
    selection: { kind: "tool", toolId: "changes" },
    files: { workspaceId, tabs: EMPTY_FILE_TABS },
    changes: { workspaceId, selectedPath: null, scope: { kind: "uncommitted" } },
  };
}

export const WORKFLOW_TOOL_ID = "workflow";
export const INTENT_TOOL_ID = "intent";

/** Intent leads every strip; Workflow follows it in a workflow thread and is never shown elsewhere. */
export function withPinnedTabs(
  view: TaskWorkbenchTemplate,
  workflowThread: boolean,
): TaskWorkbenchTemplate {
  const others = view.tools.filter((tool) => !isPinnedTool(tool));
  const tools: ToolRef[] = [
    { kind: "intent" },
    ...(workflowThread ? [{ kind: "workflow" } as const] : []),
    ...others,
  ];
  let selection = view.selection;
  if (
    selection.kind === "tool" &&
    !tools.some((tool) => toolRefId(tool) === (selection as { toolId: string }).toolId)
  ) {
    selection = { kind: "tool", toolId: others[0] ? toolRefId(others[0]) : INTENT_TOOL_ID };
  }
  if (
    selection === view.selection &&
    tools.length === view.tools.length &&
    tools.every((tool, index) => toolRefId(tool) === toolRefId(view.tools[index] as ToolRef))
  ) {
    return view;
  }
  return { ...view, tools, selection };
}

/** The first open with no saved layout lands on Intent, or on Workflow in a workflow thread. */
export function effectiveWorkbenchView(
  view: TaskWorkbenchTemplate,
  options: { readonly workflowThread: boolean; readonly hasSavedLayout: boolean },
): TaskWorkbenchTemplate {
  if (!options.hasSavedLayout)
    return withPinnedTabs(
      {
        ...view,
        selection: {
          kind: "tool",
          toolId: options.workflowThread ? WORKFLOW_TOOL_ID : INTENT_TOOL_ID,
        },
      },
      options.workflowThread,
    );
  return withPinnedTabs(view, options.workflowThread);
}

export function activeWorkbenchTool(view: TaskWorkbenchTemplate): ToolRef | undefined {
  const selection = view.selection;
  return selection.kind === "tool"
    ? view.tools.find((tool) => toolRefId(tool) === selection.toolId)
    : undefined;
}

/** Rebase explicit actions onto the saved layout before the first write. */
export function restoreWorkbenchView(
  fallback: TaskWorkbenchTemplate,
  saved: TaskWorkbenchTemplate | null,
  pendingActions: readonly WorkbenchAction[],
): { readonly view: TaskWorkbenchTemplate; readonly error: string } {
  return applyWorkbenchActions(saved ?? fallback, pendingActions);
}

function actionLimitError(view: TaskWorkbenchTemplate, action: WorkbenchAction): string {
  if (
    (action.type === "set-files" && action.files.tabs.tabs.length > MAX_WORKBENCH_FILE_TABS) ||
    (action.type === "open-file" &&
      view.files.workspaceId === action.file.workspaceId &&
      view.files.tabs.tabs.length >= MAX_WORKBENCH_FILE_TABS &&
      !view.files.tabs.tabs.includes(action.file.path))
  ) {
    return `You have ${MAX_WORKBENCH_FILE_TABS} file tabs open. Close a file tab before opening another.`;
  }
  if (
    action.type === "open-tool" &&
    !isPinnedTool(action.tool) &&
    view.tools.filter((tool) => !isPinnedTool(tool)).length >= MAX_WORKBENCH_TOOLS &&
    !view.tools.some((tool) => toolRefId(tool) === toolRefId(action.tool))
  ) {
    return "Close a tool tab before opening another.";
  }
  return "";
}

export function applyWorkbenchActions(
  initial: TaskWorkbenchTemplate,
  actions: readonly WorkbenchAction[],
): { readonly view: TaskWorkbenchTemplate; readonly error: string } {
  let view = initial;
  let error = "";
  for (const action of actions) {
    const limitError = actionLimitError(view, action);
    if (limitError) error = limitError;
    else view = reduceWorkbench(view, action);
  }
  return { view, error };
}

/** The sole transition path for a window's live tool layout. */
export function reduceWorkbench(
  view: TaskWorkbenchTemplate,
  action: WorkbenchAction,
): TaskWorkbenchTemplate {
  if (actionLimitError(view, action)) return view;
  switch (action.type) {
    case "open-tool": {
      const toolId = toolRefId(action.tool);
      const existing = view.tools.some((tool) => toolRefId(tool) === toolId);
      if (
        existing &&
        view.visibility === "visible" &&
        view.selection.kind === "tool" &&
        view.selection.toolId === toolId
      ) {
        return view;
      }
      return {
        ...view,
        visibility: "visible",
        tools: existing ? view.tools : [...view.tools, action.tool],
        selection: { kind: "tool", toolId },
      };
    }
    case "activate-tool": {
      if (action.toolId === WORKFLOW_TOOL_ID || action.toolId === INTENT_TOOL_ID)
        return reduceWorkbench(view, {
          type: "open-tool",
          tool: { kind: action.toolId },
        });
      const tool = view.tools.find((candidate) => toolRefId(candidate) === action.toolId);
      return tool ? reduceWorkbench(view, { type: "open-tool", tool }) : view;
    }
    case "close-tool": {
      if (action.toolId === WORKFLOW_TOOL_ID || action.toolId === INTENT_TOOL_ID) return view;
      const index = view.tools.findIndex((tool) => toolRefId(tool) === action.toolId);
      if (index < 0) return view;
      const tools = view.tools.filter((tool) => toolRefId(tool) !== action.toolId);
      if (tools.length === 0) {
        return { ...view, tools, selection: { kind: "chooser" } };
      }
      const selected = view.selection.kind === "tool" && view.selection.toolId === action.toolId;
      if (selected && tools.every(isPinnedTool)) {
        return { ...view, tools, selection: { kind: "tool", toolId: INTENT_TOOL_ID } };
      }
      if (view.selection.kind !== "tool" || view.selection.toolId !== action.toolId) {
        return { ...view, tools };
      }
      const neighbor = tools[Math.min(index, tools.length - 1)];
      return {
        ...view,
        tools,
        selection: neighbor ? { kind: "tool", toolId: toolRefId(neighbor) } : { kind: "chooser" },
      };
    }
    case "show-chooser":
      return view.visibility === "visible" && view.selection.kind === "chooser"
        ? view
        : { ...view, visibility: "visible", selection: { kind: "chooser" } };
    case "set-visibility":
      return view.visibility === action.visibility
        ? view
        : { ...view, visibility: action.visibility };
    case "set-files":
      return action.files === view.files ? view : { ...view, files: action.files };
    case "set-changes":
      return action.changes === view.changes ? view : { ...view, changes: action.changes };
    case "open-file": {
      const { file } = action;
      const current =
        view.files.workspaceId === file.workspaceId ? view.files.tabs : EMPTY_FILE_TABS;
      const tabs =
        file.line === undefined
          ? openFile(current, file.path)
          : openFileAtLine(current, file.path, file.line, file.endLine);
      return reduceWorkbench(
        { ...view, files: { workspaceId: file.workspaceId, tabs } },
        { type: "open-tool", tool: { kind: "files" } },
      );
    }
  }
}
