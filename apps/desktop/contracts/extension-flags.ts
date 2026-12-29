import type { DesktopAppState } from "./desktop-state";

/** Flags the app sets itself: they reach pi but are never listed for the user or remembered as defaults. */
export const APP_OWNED_FLAG_PREFIX = "pi-gui-";

/** Set to the workflow thread's session id on the lead of an epic workflow subtask. */
export const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";

/** Set to the calling thread's id on a thread that start_thread started. */
export const STARTED_BY_FLAG = "pi-gui-started-by";

export function isAppOwnedFlag(name: string): boolean {
  return name.startsWith(APP_OWNED_FLAG_PREFIX);
}

/** Set to true by New thread when the user picked a model there. */
export const MODEL_PICKED_FLAG = "pi-gui-model-picked";

/** Set by New thread to the effort the user picked there. */
export const EFFORT_PICKED_FLAG = "pi-gui-effort-picked";

/** Which of a thread's pickers hold a value the user picked; the others are on Default. */
export interface SessionPicks {
  readonly model: boolean;
  readonly effort?: string;
}

export type PickerKind = "model" | "effort";

/** The flags with one picker's pick set, or removed when `value` is undefined. */
export function withPick(
  flags: Readonly<Record<string, boolean | string>> | undefined,
  picker: PickerKind,
  value: boolean | string | undefined,
): Record<string, boolean | string> {
  const name = picker === "model" ? MODEL_PICKED_FLAG : EFFORT_PICKED_FLAG;
  const { [name]: _previous, ...rest } = flags ?? {};
  return value === undefined ? rest : { ...rest, [name]: value };
}

/** The picks a thread's saved start flags record. */
export function picksOf(
  flags: Readonly<Record<string, boolean | string>> | undefined,
): SessionPicks {
  const effort = flags?.[EFFORT_PICKED_FLAG];
  return {
    model: flags?.[MODEL_PICKED_FLAG] === true,
    ...(typeof effort === "string" ? { effort } : {}),
  };
}

/** Which of a thread's pickers are on Default. */
export function pickerDefaultsOf(
  state: Pick<DesktopAppState, "extensionFlagsBySession"> | null | undefined,
  workspaceId: string | undefined,
  sessionId: string | undefined,
) {
  const picks = picksOf(state?.extensionFlagsBySession[`${workspaceId}:${sessionId}`]);
  return { modelIsDefault: !picks.model, thinkingIsDefault: picks.effort === undefined };
}

/** The flags without the picks: no extension registers them, so pi must never receive them. */
export function withoutPicks(
  flags: Readonly<Record<string, boolean | string>> | undefined,
): Record<string, boolean | string> | undefined {
  if (!flags) return undefined;
  const { [MODEL_PICKED_FLAG]: _model, [EFFORT_PICKED_FLAG]: _effort, ...rest } = flags;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** Set to true on the thread New project starts. */
export const BOOTSTRAP_FLAG = "pi-gui-bootstrap";
