import type { AgentSession } from "@earendil-works/pi-coding-agent";

type StepEnd = (turn: { readonly toolResults: readonly unknown[] }) => boolean;

const installed = new WeakSet<object>();

/**
 * Ends a run after a step (a model reply and its tool results) when `shouldEnd` says so,
 * through pi's public `agent.finishTurn` hook. pi wraps that hook once, in the AgentSession
 * constructor (it runs the extension turn_end boundary there), so this wraps what it finds and
 * must run after construction. It installs once per session.
 */
export function installStepEnd(session: AgentSession, shouldEnd: StepEnd): void {
  if (installed.has(session)) return;
  installed.add(session);
  const inner = session.agent.finishTurn;
  session.agent.finishTurn = async (turn, signal) => {
    const decision = await inner?.(turn, signal);
    if (shouldEnd(turn)) return { action: "end" as const };
    return decision ?? undefined;
  };
}
