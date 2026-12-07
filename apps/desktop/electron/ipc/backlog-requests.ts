import { BACKLOG_TASK_ID } from "../../contracts/backlog";
import { desktopIpc } from "../../contracts/ipc";
import type { BacklogOwner } from "../platform/backlog/backlog-owner";
import type { MainFrameHandler } from "./main-frame-ipc";
import { expectNonEmptyString, expectRecord } from "./request-validation";

export type BacklogRequestsOwner = Pick<
  BacklogOwner,
  "listRepositories" | "getTasks" | "getTask" | "watch" | "unwatch"
>;

export function decodeBacklogRepositoryRequest(raw: unknown): { repositoryId: string } {
  const input = expectRecord(raw, "backlog request");
  return { repositoryId: expectNonEmptyString(input.repositoryId, "repositoryId") };
}

export function decodeBacklogTaskRequest(raw: unknown): { repositoryId: string; taskId: string } {
  const input = expectRecord(raw, "backlog request");
  const taskId = expectNonEmptyString(input.taskId, "taskId");
  if (!BACKLOG_TASK_ID.test(taskId)) {
    throw new TypeError("taskId must look like TASK-12");
  }
  return { repositoryId: expectNonEmptyString(input.repositoryId, "repositoryId"), taskId };
}

function decodeListRequest(raw: unknown): { counts: boolean } {
  const input = expectRecord(raw, "backlog request");
  return { counts: input.counts === true };
}

function decodeWatchRequest(raw: unknown): { repositoryId: string | null } {
  const input = expectRecord(raw, "backlog request");
  return {
    repositoryId:
      input.repositoryId === null ? null : expectNonEmptyString(input.repositoryId, "repositoryId"),
  };
}

export function registerBacklogRequests(
  handle: MainFrameHandler,
  owner: BacklogRequestsOwner,
): void {
  const tracked = new Set<number>();
  handle(desktopIpc.listBacklogRepositories, decodeListRequest, (input) =>
    owner.listRepositories(input),
  );
  handle(desktopIpc.getBacklogTasks, decodeBacklogRepositoryRequest, (input) =>
    owner.getTasks(input.repositoryId),
  );
  handle(desktopIpc.getBacklogTask, decodeBacklogTaskRequest, (input) =>
    owner.getTask(input.repositoryId, input.taskId),
  );
  handle(desktopIpc.watchBacklog, decodeWatchRequest, (input, request) => {
    const id = request.contents.id;
    if (!tracked.has(id)) {
      tracked.add(id);
      request.contents.once("destroyed", () => {
        tracked.delete(id);
        owner.unwatch(id);
      });
    }
    owner.watch(id, input.repositoryId);
  });
}
