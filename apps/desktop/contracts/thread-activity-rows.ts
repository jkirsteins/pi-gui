import type { SessionRecord, ThreadActivity } from "./desktop-state";

/** The activity line a thread row shows: none for a drag overlay or a thread without one. */
export function activityRows(
  session: Pick<SessionRecord, "activity">,
  overlay: boolean,
): readonly ThreadActivity[] {
  return session.activity && !overlay ? [session.activity] : [];
}
