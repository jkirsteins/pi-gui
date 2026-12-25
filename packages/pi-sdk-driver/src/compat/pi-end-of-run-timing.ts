import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { SLOW_END_OF_RUN_STEP_MS } from "@pi-gui/session-driver";

const END_OF_RUN_EVENTS = ["agent_end", "agent_before_settle", "agent_settled"] as const;

interface EndOfRunTiming {
  readonly step: (typeof END_OF_RUN_EVENTS)[number];
  readonly source: string;
  readonly durationMs: number;
}

const wrapped = new WeakSet<object>();

// pi runs extension handlers from these public `handlers` lists and gives no per-handler timing.
export function timeEndOfRunHandlers(
  session: AgentSession,
  report: (timing: EndOfRunTiming) => void,
): void {
  for (const extension of session.resourceLoader.getExtensions().extensions) {
    if (wrapped.has(extension)) continue;
    wrapped.add(extension);
    for (const step of END_OF_RUN_EVENTS) {
      const handlers = extension.handlers.get(step);
      if (!handlers) continue;
      handlers.forEach((handler, index) => {
        handlers[index] = async (...args) => {
          const started = performance.now();
          try {
            return await handler(...args);
          } finally {
            const durationMs = Math.round(performance.now() - started);
            if (durationMs >= SLOW_END_OF_RUN_STEP_MS) {
              report({ step, source: extension.path, durationMs });
            }
          }
        };
      });
    }
  }
}
