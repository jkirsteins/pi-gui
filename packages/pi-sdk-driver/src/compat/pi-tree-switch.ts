import type { AgentSession } from "@earendil-works/pi-coding-agent";

/**
 * `navigateTree`, telling `onSwitch` when the new branch is installed and before any
 * `session_tree` handler runs. pi awaits those handlers and lets them start a reply, and it has
 * no public event between the two, so this wraps the runner's `emit` for the length of the call.
 */
export async function navigateTreeReportingSwitch(
  session: AgentSession,
  targetId: string,
  options: Parameters<AgentSession["navigateTree"]>[1],
  onSwitch: () => void,
): ReturnType<AgentSession["navigateTree"]> {
  const runner = session.extensionRunner;
  const emit = runner.emit;
  runner.emit = ((event) => {
    if (event.type === "session_tree") onSwitch();
    return emit.call(runner, event);
  }) as typeof emit;
  try {
    return await session.navigateTree(targetId, options);
  } finally {
    runner.emit = emit;
  }
}
