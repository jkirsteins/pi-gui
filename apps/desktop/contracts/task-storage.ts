import { formatDiskSize } from "./disk-size";

export interface TaskStorageView {
  /** Open tasks with a known size, largest first. */
  readonly tasks: readonly {
    readonly path: string;
    readonly title: string;
    readonly project: string;
    readonly size: string;
  }[];
  readonly total: string;
  /** The number of open tasks whose size is not known, once; empty when every task has a size. */
  readonly notMeasured: readonly number[];
}

export const EMPTY_TASK_STORAGE: TaskStorageView = { tasks: [], total: "0 MB", notMeasured: [] };

export function taskStorageView(
  tasks: readonly {
    readonly path: string;
    readonly title: string;
    readonly project: string;
    readonly bytes: number | undefined;
  }[],
): TaskStorageView {
  const measured = tasks
    .flatMap((task) => (task.bytes === undefined ? [] : [{ ...task, bytes: task.bytes }]))
    .sort((a, b) => b.bytes - a.bytes);
  return {
    tasks: measured.map(({ path, title, project, bytes }) => ({
      path,
      title,
      project,
      size: formatDiskSize(bytes),
    })),
    total: formatDiskSize(measured.reduce((sum, task) => sum + task.bytes, 0)),
    notMeasured: [tasks.length - measured.length].filter((count) => count > 0),
  };
}
