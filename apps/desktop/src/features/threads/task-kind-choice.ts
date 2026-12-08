import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { TASK_KIND_FLAG } from "../../../contracts/extension-flags";
import type { NewThreadEnvironment } from "../../../contracts/desktop-state";

export type TaskKind = "spec" | "plan";

/** The Spec / Plan choice is for worktree threads of OpenSpec projects while the lifecycle is on. */
export function showsTaskKindChoice({
  environment,
  usesOpenSpec,
  runtime,
}: {
  readonly environment: NewThreadEnvironment;
  readonly usesOpenSpec: boolean;
  readonly runtime: RuntimeSnapshot | undefined;
}): boolean {
  if (environment !== "worktree" || !usesOpenSpec) return false;
  return (runtime?.extensions ?? []).some(
    (extension) =>
      extension.enabled && extension.flagDetails.some((flag) => flag.name === TASK_KIND_FLAG),
  );
}
