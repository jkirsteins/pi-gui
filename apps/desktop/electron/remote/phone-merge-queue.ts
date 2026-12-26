import { sessionKey } from "@pi-gui/session-driver";
import {
  MergeActivity,
  type MergeLane,
  type Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { expectPhoneResumeMergeLane } from "../ipc/request-validation";
import { commandResult, MAX_COMMAND_ID_CHARS } from "./phone-commands";
import { cutChars } from "./phone-questions";

const TITLE_MAX_CHARS = 120;
const ACTIVITY = {
  active: MergeActivity.Active,
  waiting: MergeActivity.Waiting,
  paused: MergeActivity.Paused,
} as const;

export const MERGE_QUEUE_BUDGET_BYTES = 16384;

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");

/** The lanes cut to the budget, keeping the first entries in lane order; a lane with every entry cut stays listed. */
function withinBudget(lanes: MergeLane[]): MergeLane[] {
  if (jsonBytes(lanes) <= MERGE_QUEUE_BUDGET_BYTES) return lanes;
  const kept: MergeLane[] = lanes.map((lane) => ({ ...lane, entries: [] }));
  let full = false;
  lanes.forEach((lane, at) => {
    for (const entry of lane.entries) {
      if (full) return;
      kept[at] = { ...kept[at]!, entries: [...kept[at]!.entries, entry] };
      if (jsonBytes(kept) > MERGE_QUEUE_BUDGET_BYTES) {
        kept[at] = { ...kept[at]!, entries: kept[at]!.entries.slice(0, -1) };
        full = true;
      }
    }
  });
  return kept;
}

/** The desktop's merge queue lanes, in the sidebar's order and with its texts, cut to the budget. */
export function projectMergeQueue(state: DesktopAppState): MergeLane[] {
  return withinBudget(
    state.mergeQueue.map((lane) => ({
      id: lane.id,
      label: cutChars(lane.label, TITLE_MAX_CHARS),
      activity: ACTIVITY[lane.activity],
      ...(lane.pausedText ? { paused_text: lane.pausedText } : {}),
      entries: lane.entries.map((entry) => ({
        thread: sessionKey({ workspaceId: entry.workspaceId, sessionId: entry.sessionId }),
        title: cutChars(entry.title, TITLE_MAX_CHARS),
        ...(entry.position === undefined ? {} : { position: entry.position }),
        head: entry.head,
        step_text: entry.stepText,
        step_since: entry.stepSince,
      })),
    })),
  );
}

export interface PhoneMergeHost {
  snapshot(): DesktopAppState;
  /** The desktop's Resume of a paused lane. */
  resumeLane(laneId: string): Promise<unknown>;
}

/** Checks one `resume_merge_lane`, then runs the desktop's Resume. */
export function handlePhoneResumeMergeLane(
  raw: unknown,
  host: PhoneMergeHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  let input: ReturnType<typeof expectPhoneResumeMergeLane>;
  try {
    input = expectPhoneResumeMergeLane(raw);
  } catch (error) {
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid command");
  }
  const paused = host
    .snapshot()
    .mergeQueue.some((lane) => lane.id === input.lane && lane.activity === "paused");
  if (!paused) return commandResult(id, "This lane is not paused.");
  return host.resumeLane(input.lane).then(
    () => commandResult(id),
    (error: unknown) =>
      commandResult(id, error instanceof Error ? error.message : "The change failed."),
  );
}
