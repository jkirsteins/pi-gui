import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type {
  DesktopAppState,
  WorkspaceRecord,
  WorktreeRecord,
} from "../../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import {
  workspaceIconKey,
  workspaceRemoveKey,
  workspaceRenameKey,
  worktreeRemoveKey,
} from "../../../app/actions/action-keys";
import { removalPatch, renameWorkspacePatch } from "../../../app/actions/state-patches";
import { nameChanges, question } from "../../../../contracts/client-core";
import {
  logUnexpectedActionError,
  type RunStateAction,
} from "../../../app/actions/use-desktop-actions";

interface UseWorkspaceMenuParams {
  readonly api: PiDesktopApi | undefined;
  readonly snapshot: DesktopAppState | null;
  readonly runStateAction: RunStateAction;
  readonly selectWorkspace: (workspaceId: string) => void;
}

export interface WorkspaceMenuState {
  readonly workspaceMenuId: string | null;
  readonly workspaceRenameId: string | null;
  readonly workspaceRenameDraft: string;
  readonly setWorkspaceRenameDraft: Dispatch<SetStateAction<string>>;
  readonly workspaceMenuWrapRef: RefObject<HTMLSpanElement | null>;
  readonly workspaceRenamePanelRef: RefObject<HTMLFormElement | null>;
  readonly workspaceRenameInputRef: RefObject<HTMLInputElement | null>;
  readonly openWorkspaceMenu: (workspaceId: string) => void;
  readonly closeWorkspaceMenu: () => void;
  readonly startRename: (workspace: WorkspaceRecord) => void;
  readonly submitRename: (workspace: WorkspaceRecord) => void;
  readonly cancelRename: () => void;
  readonly removeWorkspace: (workspace: WorkspaceRecord) => void;
  readonly hideIcon: (workspace: WorkspaceRecord) => void;
  readonly detectIcon: (workspace: WorkspaceRecord) => void;
  readonly removeWorktree: (workspaceId: string, worktree: WorktreeRecord) => void;
  readonly selectWorkspace: (workspaceId: string) => void;
  readonly runWorkspaceMenuAction: (
    event: ReactMouseEvent<HTMLElement>,
    action: () => void,
  ) => void;
}

export function useWorkspaceMenu(params: UseWorkspaceMenuParams): WorkspaceMenuState {
  const { api, snapshot, runStateAction, selectWorkspace } = params;

  const [workspaceMenuId, setWorkspaceMenuId] = useState<string | null>(null);
  const [workspaceRenameId, setWorkspaceRenameId] = useState<string | null>(null);
  const [workspaceRenameDraft, setWorkspaceRenameDraft] = useState("");

  const workspaceMenuWrapRef = useRef<HTMLSpanElement | null>(null);
  const workspaceRenamePanelRef = useRef<HTMLFormElement | null>(null);
  const workspaceRenameInputRef = useRef<HTMLInputElement | null>(null);

  // Focus/select rename input when rename starts
  useEffect(() => {
    if (!workspaceRenameId) {
      return undefined;
    }

    workspaceRenameInputRef.current?.focus();
    workspaceRenameInputRef.current?.select();
    return undefined;
  }, [workspaceRenameId]);

  // Click-outside / Escape handler for workspace menu and rename panel
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      const menuContains = workspaceMenuWrapRef.current?.contains(target) ?? false;
      const renamePanelContains = workspaceRenamePanelRef.current?.contains(target) ?? false;
      if (!menuContains && !renamePanelContains) {
        setWorkspaceMenuId(null);
        setWorkspaceRenameId(null);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setWorkspaceMenuId(null);
        setWorkspaceRenameId(null);
      }
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const openWorkspaceMenu = (workspaceId: string) => {
    setWorkspaceMenuId((current) => (current === workspaceId ? null : workspaceId));
  };

  const closeWorkspaceMenu = () => {
    setWorkspaceMenuId(null);
  };

  const startRename = (workspace: WorkspaceRecord) => {
    setWorkspaceMenuId(null);
    setWorkspaceRenameId(workspace.id);
    setWorkspaceRenameDraft(workspace.name);
  };

  const submitRename = (workspace: WorkspaceRecord) => {
    const nextName = workspaceRenameDraft.trim();
    setWorkspaceMenuId(null);
    setWorkspaceRenameId(null);
    if (!nameChanges(workspace.name, nextName)) {
      setWorkspaceRenameDraft("");
      return;
    }
    setWorkspaceRenameDraft("");
    if (!api) {
      return;
    }
    void runStateAction({
      key: workspaceRenameKey(workspace.id),
      label: "Renaming...",
      run: () => api.renameWorkspace(workspace.id, nextName),
      optimistic: renameWorkspacePatch(workspace.id, nextName),
    }).catch(logUnexpectedActionError);
  };

  const cancelRename = () => {
    setWorkspaceRenameId(null);
    setWorkspaceRenameDraft("");
  };

  const removeWorkspace = (workspace: WorkspaceRecord) => {
    const confirmed = window.confirm(question("removeFromSidebar", workspace.name));
    setWorkspaceMenuId(null);
    setWorkspaceRenameId(null);
    if (!confirmed || !api) {
      return;
    }
    void runStateAction({
      key: workspaceRemoveKey(workspace.id),
      label: "Removing...",
      quiet: true,
      run: () => api.removeWorkspace(workspace.id),
      optimistic: snapshot ? removalPatch(snapshot, "project", workspace.id) : undefined,
    }).catch(logUnexpectedActionError);
  };

  const hideIcon = (workspace: WorkspaceRecord) => {
    if (!api) {
      return;
    }
    void runStateAction({
      key: workspaceIconKey(workspace.id),
      label: "Hiding icon...",
      run: () => api.hideWorkspaceIcon(workspace.id),
    }).catch(logUnexpectedActionError);
  };

  const detectIcon = (workspace: WorkspaceRecord) => {
    if (!api) {
      return;
    }
    void runStateAction({
      key: workspaceIconKey(workspace.id),
      label: "Detecting icon...",
      run: () => api.detectWorkspaceIcon(workspace.id),
    }).catch(logUnexpectedActionError);
  };

  const removeWorktree = (workspaceId: string, worktree: WorktreeRecord) => {
    const confirmed = window.confirm(question("removeWorktree", worktree.name));
    if (!confirmed || !api) {
      return;
    }
    void runStateAction({
      key: worktreeRemoveKey(worktree.id),
      label: "Removing worktree...",
      quiet: true,
      run: () => api.removeWorktree({ workspaceId, worktreeId: worktree.id }),
      optimistic: snapshot ? removalPatch(snapshot, "worktree", worktree.id) : undefined,
    }).catch(logUnexpectedActionError);
  };

  const runWorkspaceMenuAction = (event: ReactMouseEvent<HTMLElement>, action: () => void) => {
    event.preventDefault();
    event.stopPropagation();
    setWorkspaceMenuId(null);
    action();
  };

  return {
    workspaceMenuId,
    workspaceRenameId,
    workspaceRenameDraft,
    setWorkspaceRenameDraft,
    workspaceMenuWrapRef,
    workspaceRenamePanelRef,
    workspaceRenameInputRef,
    openWorkspaceMenu,
    closeWorkspaceMenu,
    startRename,
    submitRename,
    cancelRename,
    removeWorkspace,
    hideIcon,
    detectIcon,
    removeWorktree,
    selectWorkspace,
    runWorkspaceMenuAction,
  };
}
