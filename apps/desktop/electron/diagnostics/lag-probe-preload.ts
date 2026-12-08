import { LAG_PROBE_ARGUMENT, LAG_PROBE_INTERVAL_ARGUMENT_PREFIX } from "../../contracts/lag-probe";
import {
  createRendererLagProbe,
  type LagEventEntry,
  type LagFrameEntry,
} from "./lag-probe-renderer-core";
import type { LagRecord } from "./lag-probe-format";

type IpcListener = (...args: any[]) => void;

interface IpcRendererLike {
  on(channel: string, listener: IpcListener): unknown;
  removeListener(channel: string, listener: IpcListener): unknown;
  send(channel: string, ...args: unknown[]): void;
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
  batchChannel: string,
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
    sink: { write: (records: readonly LagRecord[]) => ipcRenderer.send(batchChannel, records) },
    document: dom.document,
    isFocused: () => dom.document.hasFocus(),
    ...(interval > 0 ? { intervals: { flushMs: interval, summaryMs: interval } } : {}),
  });
  const { probe } = renderer;

  const wrapped = new Map<string, WeakMap<object, IpcListener>>();
  const addListener = ipcRenderer.on.bind(ipcRenderer);
  const removeListener = ipcRenderer.removeListener.bind(ipcRenderer);
  ipcRenderer.on = (channel, listener) => {
    const timed: IpcListener = (...args) =>
      probe.section(`ipc:${channel}`, () => Reflect.apply(listener, undefined, args) as unknown);
    let byListener = wrapped.get(channel);
    if (!byListener) wrapped.set(channel, (byListener = new WeakMap()));
    byListener.set(listener, timed);
    return addListener(channel, timed);
  };
  ipcRenderer.removeListener = (channel, listener) =>
    removeListener(channel, wrapped.get(channel)?.get(listener) ?? listener);

  observe("long-animation-frame", (entry) => renderer.onLongAnimationFrame(entry as LagFrameEntry));
  observe("event", (entry) => renderer.onEvent(entry as LagEventEntry), { durationThreshold: 100 });
  probe.start();
  dom.addEventListener("pagehide", () => probe.shutdown());

  return {
    enabled: true,
    renderSection: (tag, start, end) =>
      probe.recordSpan(tag, performance.timeOrigin + start, performance.timeOrigin + end),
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
