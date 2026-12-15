import {
  createLagProbe,
  type LagProbe,
  type LagProbeClock,
  type LagProbeIntervals,
  type LagProbeSink,
  type LagProbeTimers,
} from "./lag-probe-core";
import {
  LAG_PROBE_SLOW_FRAME_MS,
  LAG_PROBE_SLOW_INTERACTION_MS,
  type LagRendererMilestone,
} from "./lag-probe-format";

export interface LagVisibilitySource {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
}

export interface LagFrameEntry {
  readonly startTime: number;
  readonly duration: number;
  readonly blockingDuration?: number;
  readonly renderStart?: number;
  readonly styleAndLayoutStart?: number;
  readonly scripts?: readonly { readonly duration: number }[];
}

export interface LagEventEntry {
  readonly name: string;
  readonly duration: number;
  readonly startTime: number;
  readonly processingStart: number;
  readonly processingEnd: number;
  readonly target?: {
    readonly tagName?: string;
    getAttribute?(name: string): string | null;
  } | null;
}

export interface RendererLagProbeOptions {
  readonly clock: LagProbeClock;
  readonly timers: LagProbeTimers;
  readonly sink: LagProbeSink;
  readonly document: LagVisibilitySource;
  readonly isFocused?: () => boolean;
  readonly intervals?: Partial<LagProbeIntervals>;
}

export interface RendererLagProbe {
  readonly probe: LagProbe;
  onLongAnimationFrame(entry: LagFrameEntry): void;
  onEvent(entry: LagEventEntry): void;
  /** Sends a milestone once per name; main computes its offset from process start. */
  milestone(name: LagRendererMilestone, at: number): void;
}

const DYNAMIC_TEST_IDS: readonly (readonly [prefix: string, target: string])[] = [
  ["diff-panel-reviewed-", "diff-panel-reviewed"],
  ["tree-row-", "tree-row"],
  ["workbench-tab-[", "workbench-tab-extension"],
];

function safeInteractionTarget(target: LagEventEntry["target"]): string {
  const testId = target?.getAttribute?.("data-testid");
  if (testId) {
    const match = DYNAMIC_TEST_IDS.find(([prefix]) => testId.startsWith(prefix));
    return match ? match[1] : testId;
  }
  return target?.tagName?.toLowerCase() || "unknown";
}

const INTERACTION_EVENTS = new Set([
  "keydown",
  "keyup",
  "keypress",
  "click",
  "dblclick",
  "mousedown",
  "mouseup",
  "pointerdown",
  "pointerup",
  "pointerover",
]);
/** A tick this late means the machine slept; there is no suspend event in a renderer. */
const SLEEP_DELAY_MS = 10_000;

export function createRendererLagProbe(options: RendererLagProbeOptions): RendererLagProbe {
  const probe = createLagProbe({
    enabled: true,
    process: "renderer",
    clock: options.clock,
    timers: options.timers,
    sink: options.sink,
    ignoreDelayOverMs: SLEEP_DELAY_MS,
    ...(options.isFocused ? { isFocused: options.isFocused } : {}),
    ...(options.intervals ? { intervals: options.intervals } : {}),
  });
  const { document } = options;
  if (document.visibilityState === "hidden") probe.setPaused(true);
  document.addEventListener("visibilitychange", () =>
    probe.setPaused(document.visibilityState === "hidden"),
  );
  function frame(entry: LagFrameEntry): void {
    if (entry.duration < LAG_PROBE_SLOW_FRAME_MS) return;
    const end = entry.startTime + entry.duration;
    const scriptsMs = (entry.scripts ?? []).reduce((total, script) => total + script.duration, 0);
    const beforeRender = entry.renderStart ? entry.renderStart - entry.startTime : entry.duration;
    const styleLayout = entry.styleAndLayoutStart
      ? Math.max(0, end - entry.styleAndLayoutStart)
      : 0;
    probe.add({
      type: "frame",
      at: options.clock.now(),
      duration: entry.duration,
      script: Math.max(0, scriptsMs > 0 ? scriptsMs : beforeRender),
      styleLayout,
      blocking: entry.blockingDuration ?? 0,
    });
  }
  function interaction(entry: LagEventEntry): void {
    if (entry.duration < LAG_PROBE_SLOW_INTERACTION_MS || !INTERACTION_EVENTS.has(entry.name)) {
      return;
    }
    const target = entry.target;
    probe.add({
      type: "interaction",
      at: options.clock.now(),
      name: entry.name,
      target: safeInteractionTarget(target),
      duration: entry.duration,
      inputDelay: Math.max(0, entry.processingStart - entry.startTime),
      processing: Math.max(0, entry.processingEnd - entry.processingStart),
    });
  }
  const sent = new Set<LagRendererMilestone>();
  return {
    probe,
    milestone: (name, at) =>
      probe.measure(() => {
        if (sent.has(name)) return;
        sent.add(name);
        probe.add({ type: "milestone", at, name });
      }),
    onLongAnimationFrame: (entry) => probe.measure(() => frame(entry)),
    onEvent: (entry) => probe.measure(() => interaction(entry)),
  };
}
