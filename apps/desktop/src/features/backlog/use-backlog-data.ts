import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BacklogErrorKind,
  BacklogRepository,
  BacklogResult,
  BacklogTaskFull,
  BacklogTaskList,
} from "../../../contracts/backlog";
import type { PiDesktopApi } from "../../../contracts/ipc";

export interface BacklogLoadProblem {
  readonly kind: BacklogErrorKind;
  readonly message: string;
}

function problemOf(result: Extract<BacklogResult<unknown>, { ok: false }>): BacklogLoadProblem {
  return { kind: result.kind, message: result.message };
}

function problemFromError(error: unknown): BacklogLoadProblem {
  return { kind: "cli-error", message: error instanceof Error ? error.message : String(error) };
}

/**
 * Repositories the Backlog view can offer, reread when the set of workspaces changes or the window
 * refocuses. Only the newest request's answer is kept. `ready` is true once an answer for the
 * current set of workspaces has arrived.
 */
export function useBacklogRepositories(
  api: PiDesktopApi | undefined,
  workspaceSignature: string,
): {
  readonly repositories: readonly BacklogRepository[];
  readonly ready: boolean;
  readonly refresh: (counts: boolean) => void;
} {
  const [loaded, setLoaded] = useState<{
    readonly signature: string;
    readonly repositories: readonly BacklogRepository[];
  }>();
  const signatureRef = useRef(workspaceSignature);
  signatureRef.current = workspaceSignature;
  const latestRequestRef = useRef(0);
  const refresh = useCallback(
    (counts: boolean) => {
      if (!api) return;
      const signature = signatureRef.current;
      const request = ++latestRequestRef.current;
      api
        .listBacklogRepositories({ counts })
        .then((repositories) => {
          if (request === latestRequestRef.current && signature === signatureRef.current)
            setLoaded({ signature, repositories });
        })
        .catch((error: unknown) => {
          console.error("[renderer] listBacklogRepositories failed", error);
        });
    },
    [api],
  );
  useEffect(() => {
    refresh(false);
  }, [refresh, workspaceSignature]);
  useEffect(() => api?.onWindowFocused(() => refresh(false)), [api, refresh]);
  return {
    refresh,
    repositories: loaded?.repositories ?? [],
    ready: loaded?.signature === workspaceSignature,
  };
}

export type BacklogListState =
  | { readonly repositoryId: string; readonly status: "loading" }
  | { readonly repositoryId: string; readonly status: "ready"; readonly list: BacklogTaskList }
  | {
      readonly repositoryId: string;
      readonly status: "error";
      readonly problem: BacklogLoadProblem;
    };

/**
 * One repository's tasks, kept fresh while mounted: main watches the repository's `backlog/`
 * folder and the list is read again on each change, one request at a time.
 */
export function useBacklogTasks(
  api: PiDesktopApi | undefined,
  repositoryId: string | undefined,
): { readonly state: BacklogListState | undefined; readonly revision: number } {
  const [state, setState] = useState<BacklogListState | undefined>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!api || !repositoryId) {
      setState(undefined);
      return;
    }
    let current = true;
    let inFlight = false;
    let again = false;
    setState({ repositoryId, status: "loading" });
    const load = () => {
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      api
        .getBacklogTasks({ repositoryId })
        .then((result) => {
          if (!current) return;
          setState(
            result.ok
              ? { repositoryId, status: "ready", list: result.value }
              : { repositoryId, status: "error", problem: problemOf(result) },
          );
          setRevision((value) => value + 1);
        })
        .catch((error: unknown) => {
          if (current)
            setState({ repositoryId, status: "error", problem: problemFromError(error) });
        })
        .finally(() => {
          inFlight = false;
          if (current && again) {
            again = false;
            load();
          }
        });
    };
    load();
    void api.watchBacklog({ repositoryId }).catch((error: unknown) => {
      console.error("[renderer] watchBacklog failed", error);
    });
    const stopListening = api.onBacklogChanged((event) => {
      if (event.repositoryId === repositoryId) load();
    });
    return () => {
      current = false;
      stopListening();
      void api.watchBacklog({ repositoryId: null }).catch(() => {});
    };
  }, [api, repositoryId]);

  return { state, revision };
}

export type BacklogDetailState =
  | { readonly taskId: string; readonly status: "loading" }
  | { readonly taskId: string; readonly status: "ready"; readonly task: BacklogTaskFull }
  | { readonly taskId: string; readonly status: "error"; readonly problem: BacklogLoadProblem };

/** The selected task's full record; read again whenever the list reloads. */
export function useBacklogTask(
  api: PiDesktopApi | undefined,
  repositoryId: string | undefined,
  taskId: string | undefined,
  revision: number,
): BacklogDetailState | undefined {
  const [state, setState] = useState<BacklogDetailState | undefined>();
  useEffect(() => {
    if (!api || !repositoryId || !taskId) {
      setState(undefined);
      return;
    }
    let current = true;
    setState((previous) =>
      previous?.taskId === taskId ? previous : { taskId, status: "loading" },
    );
    api
      .getBacklogTask({ repositoryId, taskId })
      .then((result) => {
        if (!current) return;
        setState(
          result.ok
            ? { taskId, status: "ready", task: result.value }
            : { taskId, status: "error", problem: problemOf(result) },
        );
      })
      .catch((error: unknown) => {
        if (current) setState({ taskId, status: "error", problem: problemFromError(error) });
      });
    return () => {
      current = false;
    };
  }, [api, repositoryId, taskId, revision]);
  return state;
}
