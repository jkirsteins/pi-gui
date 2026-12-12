import { LAG_PROBE_ARGUMENT, LAG_PROBE_INTERVAL_ARGUMENT_PREFIX } from "../../contracts/lag-probe";
import {
  createRendererLagProbe,
  type LagEventEntry,
  type LagFrameEntry,
} from "./lag-probe-renderer-core";
import { timeEmitter } from "./lag-probe-core";
import type { LagRecord } from "./lag-probe-format";

interface IpcRendererLike {
  emit(channel: string, ...args: unknown[]): boolean;
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}

export interface LagProbePreloadChannels {
  readonly batch: string;
  readonly stateRequest: string;
  readonly stateChanged: string;
  readonly selectedTranscriptRequest: string;
  readonly selectedTranscriptChanged: string;
}

/** The browser globals a preload has; the electron tsconfig has no DOM library. */
interface PreloadGlobals {
  readonly document: {
    readonly visibilityState: string;
    addEventListener(type: "visibilitychange", listener: () => void): void;
    hasFocus(): boolean;
  };
  addEventListener(type: "pagehide", listener: () => void): void;
  readonly PerformanceObserver: new (callback: (list: { getEntries(): unknown[] }) => void) => {
    observe(options: object): void;
  };
}
const dom = globalThis as unknown as PreloadGlobals;

export interface RendererLagProbeApi {
  readonly enabled: true;
  renderSection(tag: string, start: number, end: number): void;
}

/**
 * Starts the renderer probe in a preload when the window was opened with the probe argument.
 * Returns the API to expose to the page, or undefined when the probe is off.
 */
export function installPreloadLagProbe(
  ipcRenderer: IpcRendererLike,
  argv: readonly string[],
  channels: LagProbePreloadChannels,
): RendererLagProbeApi | undefined {
  if (!argv.includes(LAG_PROBE_ARGUMENT)) return undefined;
  const intervalArgument = argv.find((value) =>
    value.startsWith(LAG_PROBE_INTERVAL_ARGUMENT_PREFIX),
  );
  const interval = Number(intervalArgument?.slice(LAG_PROBE_INTERVAL_ARGUMENT_PREFIX.length));
  const clock = { now: () => performance.timeOrigin + performance.now() };
  const renderer = createRendererLagProbe({
    clock,
    timers: {
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) => clearInterval(handle as number),
    },
    sink: { write: (records: readonly LagRecord[]) => ipcRenderer.send(channels.batch, records) },
    document: dom.document,
    isFocused: () => dom.document.hasFocus(),
    ...(interval > 0 ? { intervals: { flushMs: interval, summaryMs: interval } } : {}),
  });
  const { probe } = renderer;

  // Electron delivers pushed messages through `emit`, so every listener is covered unchanged.
  timeEmitter(ipcRenderer, "ipc:", probe);

  observe("long-animation-frame", (entry) => renderer.onLongAnimationFrame(entry as LagFrameEntry));
  observe("event", (entry) => renderer.onEvent(entry as LagEventEntry), { durationThreshold: 100 });
  observe(
    "paint",
    (entry) => {
      const paint = entry as { name: string; startTime: number };
      if (paint.name === "first-contentful-paint") {
        renderer.milestone("first-paint", performance.timeOrigin + paint.startTime);
      }
    },
    { buffered: true },
  );
  probe.start();
  watchFirstData(ipcRenderer, channels, (name) => renderer.milestone(name, clock.now()));
  dom.addEventListener("pagehide", () => probe.shutdown());

  return {
    enabled: true,
    renderSection: (tag, start, end) =>
      probe.recordSpan(tag, performance.timeOrigin + start, performance.timeOrigin + end),
  };
}

/** The first of the pulled answer and the pushed message marks each milestone. */
function watchFirstData(
  ipcRenderer: IpcRendererLike,
  channels: LagProbePreloadChannels,
  mark: (name: "first-state" | "first-transcript") => void,
): void {
  ipcRenderer.on(channels.stateChanged, () => mark("first-state"));
  ipcRenderer.on(channels.selectedTranscriptChanged, (_event, payload) => {
    if (payload) mark("first-transcript");
  });
  const invoke = ipcRenderer.invoke.bind(ipcRenderer);
  ipcRenderer.invoke = (channel, ...args) => {
    const answer = invoke(channel, ...args);
    if (channel === channels.stateRequest) {
      answer.then(
        () => mark("first-state"),
        () => undefined,
      );
    } else if (channel === channels.selectedTranscriptRequest) {
      answer.then(
        (record) => {
          if (record) mark("first-transcript");
        },
        () => undefined,
      );
    }
    return answer;
  };
}

function observe(type: string, onEntry: (entry: unknown) => void, extra: object = {}): void {
  try {
    new dom.PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({
      type,
      ...extra,
    });
  } catch {
    // An older Chromium lacks the entry type; the drift timer still works.
  }
}
