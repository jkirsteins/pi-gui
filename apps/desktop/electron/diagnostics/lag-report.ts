import {
  LAG_PROBE_OVERHEAD_BUDGET_PCT,
  type LagBlockRecord,
  type LagFrameRecord,
  type LagInteractionRecord,
  type LagLoadRecord,
  type LagMilestoneName,
  type LagMilestoneRecord,
  type LagProbeProcess,
  type LagRecord,
  type LagStartRecord,
  type LagSummaryRecord,
} from "./lag-probe-format";

export interface WorkloadPhase {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

export interface WorkloadInfo {
  readonly size?: string;
  readonly commit?: string;
  readonly label?: string;
  readonly phases: readonly WorkloadPhase[];
  /** Base names of the extensions the run loaded. */
  readonly extensions?: readonly string[];
  /** The load sample taken just before the run. */
  readonly loadSample?: { readonly busy: boolean; readonly otherCpuPct?: number };
}

export interface ReportRun {
  readonly name: string;
  readonly records: readonly LagRecord[];
  readonly workload?: WorkloadInfo;
}

const INTERACTION_HEADER = [
  "Event",
  "Count",
  "p50 ms",
  "Max ms",
  "Max input delay ms",
  "Max processing ms",
];
const TOP_SOURCES = 15;
const TOP_SECTIONS = 10;
export const UNTAGGED = "(untagged)";

export interface SourceStats {
  readonly blocks: number;
  readonly total: number;
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
}

export interface ProcessAnalysis {
  readonly blocks: number;
  readonly total: number;
  readonly calmBlocks: number;
  readonly calmTotal: number;
  readonly busyBlocks: number;
  readonly busyTotal: number;
  readonly sources: ReadonlyMap<string, SourceStats>;
  readonly busiest: readonly { name: string; calls: number; total: number; max: number }[];
  readonly overheadPct: number;
}

export interface RunAnalysis {
  readonly run: ReportRun;
  readonly start: LagStartRecord;
  readonly noisy: boolean;
  readonly main: ProcessAnalysis;
  readonly renderer: ProcessAnalysis;
  readonly frames: readonly LagFrameRecord[];
  readonly interactions: readonly LagInteractionRecord[];
  readonly loads: readonly LagLoadRecord[];
  readonly mainSummaries: readonly LagSummaryRecord[];
  readonly phases: readonly { name: string; durationMs: number; main: number; renderer: number }[];
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function percentile(values: readonly number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] ?? 0;
}

/** The middle value; the mean of the two middle values for an even count. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function formatNumber(value: number): string {
  const rounded = Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return String(rounded);
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const formatPct = (value: number) => `${(Math.round(value * 10) / 10).toFixed(1)}%`;

export function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

function analyzeProcess(
  records: readonly LagRecord[],
  process: LagProbeProcess,
  sectionCostNs: number,
): ProcessAnalysis {
  const blocks = records.filter(
    (record): record is LagBlockRecord => record.type === "block" && record.process === process,
  );
  const shares = new Map<string, number[]>();
  for (const block of blocks) {
    const tagged = sum(block.sections.map(([, self]) => self));
    const scale = tagged > block.delay && tagged > 0 ? block.delay / tagged : 1;
    let attributed = 0;
    for (const [tag, self] of block.sections) {
      const share = self * scale;
      attributed += share;
      shares.set(tag, [...(shares.get(tag) ?? []), share]);
    }
    const rest = Math.max(0, block.delay - attributed);
    if (rest > 0) shares.set(UNTAGGED, [...(shares.get(UNTAGGED) ?? []), rest]);
  }
  const sources = new Map<string, SourceStats>();
  for (const [tag, values] of shares) {
    sources.set(tag, {
      blocks: values.length,
      total: sum(values),
      p50: percentile(values, 0.5),
      p95: percentile(values, 0.95),
      max: Math.max(...values),
    });
  }
  const summaries = records.filter(
    (record): record is LagSummaryRecord => record.type === "summary" && record.process === process,
  );
  const totals = new Map<string, { calls: number; total: number; max: number }>();
  for (const summary of summaries) {
    for (const [name, section] of Object.entries(summary.sections)) {
      const slot = totals.get(name) ?? { calls: 0, total: 0, max: 0 };
      totals.set(name, {
        calls: slot.calls + section.calls,
        total: slot.total + section.total,
        max: Math.max(slot.max, section.max),
      });
    }
  }
  const calm = blocks.filter((block) => !block.busy);
  const busy = blocks.filter((block) => block.busy);
  return {
    blocks: blocks.length,
    total: sum(blocks.map((block) => block.delay)),
    calmBlocks: calm.length,
    calmTotal: sum(calm.map((block) => block.delay)),
    busyBlocks: busy.length,
    busyTotal: sum(busy.map((block) => block.delay)),
    sources,
    busiest: [...totals]
      .map(([name, value]) => ({ name, ...value }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    overheadPct: overheadPct(summaries, sectionCostNs),
  };
}

/** The worst window's probe cost: own callback time plus section calls at the measured cost. */
function overheadPct(summaries: readonly LagSummaryRecord[], fallbackCostNs: number): number {
  const byWindow = new Map<number, { cost: number; interval: number }>();
  for (const summary of summaries) {
    const key = summary.windowId ?? -1;
    const slot = byWindow.get(key) ?? { cost: 0, interval: 0 };
    slot.cost +=
      summary.probeMs + (summary.sectionCalls * (summary.sectionCostNs ?? fallbackCostNs)) / 1e6;
    slot.interval += summary.intervalMs;
    byWindow.set(key, slot);
  }
  return Math.max(
    0,
    ...[...byWindow.values()].map((slot) =>
      slot.interval > 0 ? (slot.cost / slot.interval) * 100 : 0,
    ),
  );
}

export function analyze(run: ReportRun): RunAnalysis {
  const start = run.records.find((record): record is LagStartRecord => record.type === "start");
  if (!start) throw new Error(`${run.name} has no start record`);
  const loads = run.records.filter((record): record is LagLoadRecord => record.type === "load");
  const main = analyzeProcess(run.records, "main", start.sectionCostNs);
  const renderer = analyzeProcess(run.records, "renderer", start.sectionCostNs);
  const blocksIn = (process: LagProbeProcess, from: number, to: number) =>
    sum(
      run.records.flatMap((record) =>
        record.type === "block" &&
        record.process === process &&
        record.at >= from &&
        record.at <= to
          ? [record.delay]
          : [],
      ),
    );
  return {
    run,
    start,
    noisy: Boolean(run.workload?.loadSample?.busy) || loads.some((load) => load.busy),
    main,
    renderer,
    frames: run.records.filter((record): record is LagFrameRecord => record.type === "frame"),
    interactions: run.records.filter(
      (record): record is LagInteractionRecord => record.type === "interaction",
    ),
    loads,
    mainSummaries: run.records.filter(
      (record): record is LagSummaryRecord =>
        record.type === "summary" && record.process === "main",
    ),
    phases: (run.workload?.phases ?? []).map((phase) => ({
      name: phase.name,
      durationMs: phase.end - phase.start,
      main: blocksIn("main", phase.start, phase.end),
      renderer: blocksIn("renderer", phase.start, phase.end),
    })),
  };
}

function overheadLine(analyses: readonly RunAnalysis[]): string {
  const main = Math.max(...analyses.map((entry) => entry.main.overheadPct));
  const renderer = Math.max(...analyses.map((entry) => entry.renderer.overheadPct));
  const over = main > LAG_PROBE_OVERHEAD_BUDGET_PCT || renderer > LAG_PROBE_OVERHEAD_BUDGET_PCT;
  return `Probe overhead: main ${formatPct(main)}, renderer ${formatPct(renderer)} (budget ${LAG_PROBE_OVERHEAD_BUDGET_PCT}%)${over ? " - OVER BUDGET" : ""}`;
}

function blocksSummary(label: string, analysis: ProcessAnalysis): string {
  return [
    `${label}: ${plural(analysis.blocks, "block")}, ${formatNumber(analysis.total)} ms blocked in total`,
    `- Machine calm: ${plural(analysis.calmBlocks, "block")}, ${formatNumber(analysis.calmTotal)} ms`,
    `- Machine busy: ${plural(analysis.busyBlocks, "block")}, ${formatNumber(analysis.busyTotal)} ms`,
  ].join("\n");
}

function sourcesTable(sources: ReadonlyMap<string, SourceStats>): string {
  const rows = [...sources]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .slice(0, TOP_SOURCES)
    .map(([name, stats]) => [
      name,
      String(stats.blocks),
      formatNumber(stats.total),
      formatNumber(stats.p50),
      formatNumber(stats.p95),
      formatNumber(stats.max),
    ]);
  return rows.length
    ? table(["Source", "Blocks", "Total ms", "p50 ms", "p95 ms", "Max ms"], rows)
    : "No blocks recorded.";
}

function busiestTable(analysis: ProcessAnalysis): string {
  const rows = analysis.busiest
    .slice(0, TOP_SECTIONS)
    .map((entry) => [
      entry.name,
      String(entry.calls),
      formatNumber(entry.total),
      formatNumber(entry.max),
    ]);
  return rows.length
    ? table(["Section", "Calls", "Total ms", "Max ms"], rows)
    : "No section time recorded.";
}

function processSection(
  title: string,
  analysis: ProcessAnalysis,
  extra: readonly string[] = [],
): string {
  return [
    `## ${title}`,
    blocksSummary(title, analysis),
    "### Largest sources of lag",
    sourcesTable(analysis.sources),
    ...extra,
    "### Busiest sections (own time per summary interval)",
    busiestTable(analysis),
  ].join("\n\n");
}

function loadSection(entry: RunAnalysis): string {
  const loads = entry.loads;
  if (loads.length === 0) return "## Machine load\n\nNo load samples recorded.";
  const stat = (values: readonly number[], unit = "") =>
    `median ${formatNumber(median(values))}${unit}, max ${formatNumber(Math.max(...values))}${unit}`;
  return [
    "## Machine load",
    [
      `- Samples: ${loads.length} (${loads.filter((load) => load.busy).length} busy)`,
      `- 1-minute load average: ${stat(loads.map((load) => load.load1))} on ${entry.start.cores} cores`,
      `- Whole machine CPU: ${stat(
        loads.map((load) => load.machineCpuPct),
        "%",
      )}`,
      `- pi-gui CPU: ${stat(
        loads.map((load) => load.appCpuPct),
        "%",
      )}`,
      `- Other programs CPU: ${stat(
        loads.map((load) => load.otherCpuPct),
        "%",
      )}`,
    ].join("\n"),
  ].join("\n\n");
}

function loopDelayLine(entry: RunAnalysis): string {
  const summaries = entry.mainSummaries;
  if (summaries.length === 0) return "No event-loop delay recorded.";
  return `Event-loop delay in main: p50 ${formatNumber(median(summaries.map((s) => s.loopDelay.p50)))} ms (median of summaries), p99 ${formatNumber(Math.max(...summaries.map((s) => s.loopDelay.p99)))} ms (worst summary), max ${formatNumber(Math.max(...summaries.map((s) => s.loopDelay.max)))} ms`;
}

function framesSection(entry: RunAnalysis): string {
  const { frames } = entry;
  if (frames.length === 0) return "## Slow frames\n\nNo frames of 50 ms or more.";
  const durations = frames.map((frame) => frame.duration);
  return [
    "## Slow frames",
    `${plural(frames.length, "frame")} of 50 ms or more, ${formatNumber(sum(durations))} ms in total (p50 ${formatNumber(median(durations))} ms, max ${formatNumber(Math.max(...durations))} ms). Script ${formatNumber(sum(frames.map((frame) => frame.script)))} ms, style and layout ${formatNumber(sum(frames.map((frame) => frame.styleLayout)))} ms.`,
  ].join("\n\n");
}

function typingAndHoverSection(analyses: readonly RunAnalysis[]): string {
  const stat = (entry: RunAnalysis, name: string): [string, string] => {
    const durations = entry.interactions.filter((i) => i.name === name).map((i) => i.duration);
    return [
      String(durations.length),
      durations.length === 0 ? "-" : formatNumber(median(durations)),
    ];
  };
  const rows = analyses.map((entry) => [
    entry.run.name,
    ...stat(entry, "keydown"),
    ...stat(entry, "pointerover"),
  ]);
  return [
    "## Typing and hover",
    table(["Run", "Slow key presses", "Key median ms", "Slow hovers", "Hover median ms"], rows),
  ].join("\n\n");
}

function interactionsSection(entry: RunAnalysis): string {
  if (entry.interactions.length === 0) {
    return "## Slow interactions\n\nNo key presses, clicks or hovers of 100 ms or more.";
  }
  const groups = new Map<string, LagInteractionRecord[]>();
  for (const interaction of entry.interactions) {
    const key = `${interaction.name} on ${interaction.target}`;
    groups.set(key, [...(groups.get(key) ?? []), interaction]);
  }
  const rows = [...groups]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([key, items]) => [
      key,
      String(items.length),
      formatNumber(median(items.map((item) => item.duration))),
      formatNumber(Math.max(...items.map((item) => item.duration))),
      formatNumber(Math.max(...items.map((item) => item.inputDelay))),
      formatNumber(Math.max(...items.map((item) => item.processing))),
    ]);
  return ["## Slow interactions", table(INTERACTION_HEADER, rows)].join("\n\n");
}

const STARTUP_MILESTONES: readonly (readonly [LagMilestoneName, string])[] = [
  ["app-ready", "App ready"],
  ["store-ready", "Store ready"],
  ["window-created", "Window created"],
  ["window-shown", "Window shown"],
  ["first-paint", "First renderer paint"],
  ["first-state", "First state in renderer"],
  ["first-transcript", "First transcript in renderer"],
];

function blockSections(block: LagBlockRecord): string {
  const parts = block.sections.slice(0, 3).map(([tag, self]) => `${tag} ${formatNumber(self)}`);
  if (block.untagged > 0) parts.push(`(untagged) ${formatNumber(block.untagged)}`);
  return parts.join(", ");
}

function startupSection(entry: RunAnalysis): string | undefined {
  const processStartAt = entry.start.processStartAt;
  if (typeof processStartAt !== "number") return undefined;
  const { records } = entry.run;
  const milestones = records.filter(
    (record): record is LagMilestoneRecord => record.type === "milestone",
  );
  const rows = STARTUP_MILESTONES.map(([name, label]) => {
    const found = milestones.find((record) => record.name === name);
    return [
      label,
      found?.sinceProcessStart === undefined ? "-" : formatNumber(found.sinceProcessStart),
    ];
  });
  const shown = milestones.find((record) => record.name === "window-shown");
  let blocks: string;
  if (!shown) {
    blocks = "No window-shown milestone recorded.";
  } else {
    const early = records
      .filter(
        (record): record is LagBlockRecord =>
          record.type === "block" && record.at - record.delay < shown.at,
      )
      .sort((a, b) => a.at - a.delay - (b.at - b.delay));
    blocks =
      early.length === 0
        ? "No blocks before the window was shown."
        : table(
            ["Process", "Start ms", "Delay ms", "Sections"],
            early.map((block) => [
              block.process,
              formatNumber(block.at - block.delay - processStartAt),
              formatNumber(block.delay),
              blockSections(block),
            ]),
          );
  }
  return [
    "## Startup",
    table(["Milestone", "ms from process start"], rows),
    "### Blocks before the window was shown",
    blocks,
  ].join("\n\n");
}

function gcText(count: number, total: number, max: number): string {
  return `${plural(count, "pause")}, ${formatNumber(total)} ms in total, longest ${formatNumber(max)} ms`;
}

function gcOf(entry: RunAnalysis): { count: number; total: number; max: number } | undefined {
  const found = entry.mainSummaries.flatMap((summary) => (summary.gc ? [summary.gc] : []));
  if (found.length === 0) return undefined;
  return {
    count: sum(found.map((gc) => gc.count)),
    total: sum(found.map((gc) => gc.total)),
    max: Math.max(...found.map((gc) => gc.max)),
  };
}

function gcLine(entry: RunAnalysis): string[] {
  const gc = gcOf(entry);
  return gc ? [`Garbage collection in main: ${gcText(gc.count, gc.total, gc.max)}`] : [];
}

function medianGcLine(analyses: readonly RunAnalysis[]): string[] {
  const found = analyses.flatMap((entry) => gcOf(entry) ?? []);
  if (found.length === 0) return [];
  const stat = (pick: (gc: { count: number; total: number; max: number }) => number) =>
    median(analyses.map((entry) => pick(gcOf(entry) ?? { count: 0, total: 0, max: 0 })));
  return [
    `Garbage collection in main (median of runs): ${gcText(
      stat((gc) => gc.count),
      stat((gc) => gc.total),
      stat((gc) => gc.max),
    )}`,
  ];
}

function singleReport(entry: RunAnalysis, header: readonly string[]): string {
  const { start } = entry;
  const lastAt = Math.max(...entry.run.records.map((record) => record.at));
  return [
    ...header,
    "## Recording",
    [
      `- File: ${entry.run.name}`,
      `- App ${start.appVersion}, Electron ${start.electronVersion}, ${start.platform}, ${start.cores} cores`,
      `- Length: ${formatNumber((lastAt - start.at) / 1000)} s`,
    ].join("\n"),
    ...[startupSection(entry)].filter((text) => text !== undefined),
    loadSection(entry),
    processSection("Main process", entry.main, [loopDelayLine(entry), ...gcLine(entry)]),
    processSection("Renderer", entry.renderer),
    framesSection(entry),
    interactionsSection(entry),
    typingAndHoverSection([entry]),
    ...(entry.phases.length > 0 ? [phaseSection([entry])] : []),
  ].join("\n\n");
}

function runRows(analyses: readonly RunAnalysis[]): string {
  const columns = [
    (entry: RunAnalysis) => entry.main.blocks,
    (entry: RunAnalysis) => entry.main.total,
    (entry: RunAnalysis) => entry.renderer.blocks,
    (entry: RunAnalysis) => entry.renderer.total,
    (entry: RunAnalysis) => entry.frames.length,
    (entry: RunAnalysis) => entry.interactions.length,
  ];
  const rows = analyses.map((entry) => [
    entry.run.name,
    entry.noisy ? "noisy" : "calm",
    ...columns.map((column) => formatNumber(column(entry))),
  ]);
  const count = analyses.length;
  rows.push([
    `Median of ${plural(count, "run")}`,
    "",
    ...columns.map((column) => formatNumber(median(analyses.map(column)))),
  ]);
  return table(
    [
      "Run",
      "Machine",
      "Main blocks",
      "Main blocked ms",
      "Renderer blocks",
      "Renderer blocked ms",
      "Slow frames",
      "Slow interactions",
    ],
    rows,
  );
}

export function medianSources(
  analyses: readonly RunAnalysis[],
  pick: (entry: RunAnalysis) => ProcessAnalysis,
) {
  const names = new Set(analyses.flatMap((entry) => [...pick(entry).sources.keys()]));
  const result = new Map<string, SourceStats>();
  for (const name of names) {
    const stats = analyses.map(
      (entry) => pick(entry).sources.get(name) ?? { blocks: 0, total: 0, p50: 0, p95: 0, max: 0 },
    );
    result.set(name, {
      blocks: median(stats.map((stat) => stat.blocks)),
      total: median(stats.map((stat) => stat.total)),
      p50: median(stats.map((stat) => stat.p50)),
      p95: median(stats.map((stat) => stat.p95)),
      max: median(stats.map((stat) => stat.max)),
    });
  }
  return result;
}

function phaseSection(analyses: readonly RunAnalysis[]): string {
  const names = [...new Set(analyses.flatMap((entry) => entry.phases.map((phase) => phase.name)))];
  const rows = names.map((name) => {
    const found = analyses.flatMap((entry) => entry.phases.filter((phase) => phase.name === name));
    return [
      name,
      formatNumber(median(found.map((phase) => phase.durationMs))),
      formatNumber(median(found.map((phase) => phase.main))),
      formatNumber(median(found.map((phase) => phase.renderer))),
    ];
  });
  const title =
    analyses.length > 1 ? "Blocked time per phase (median of runs)" : "Blocked time per phase";
  return [
    `## ${title}`,
    table(["Phase", "Duration ms", "Main blocked ms", "Renderer blocked ms"], rows),
  ].join("\n\n");
}

const medianOf = (analyses: readonly RunAnalysis[], pick: (entry: RunAnalysis) => number) =>
  formatNumber(median(analyses.map(pick)));

function medianCalmBusy(analyses: readonly RunAnalysis[]): string {
  const rows = (["main", "renderer"] as const).flatMap((process) =>
    (["calm", "busy"] as const).map((kind) => [
      `${process === "main" ? "Main" : "Renderer"}, machine ${kind}`,
      medianOf(analyses, (entry) => entry[process][`${kind}Blocks`]),
      medianOf(analyses, (entry) => entry[process][`${kind}Total`]),
    ]),
  );
  return [
    "## Blocks by machine state (median of runs)",
    table(["Blocks", "Count", "Total ms"], rows),
  ].join("\n\n");
}

function medianLoad(analyses: readonly RunAnalysis[]): string {
  const loadStat = (pick: (load: LagLoadRecord) => number) =>
    formatNumber(median(analyses.map((entry) => median(entry.loads.map(pick)))));
  const busySamples = formatNumber(
    median(analyses.map((entry) => entry.loads.filter((load) => load.busy).length)),
  );
  return [
    "## Machine load (median of runs)",
    [
      `- Samples per run: ${formatNumber(median(analyses.map((entry) => entry.loads.length)))} (${busySamples} busy)`,
      `- 1-minute load average: ${loadStat((load) => load.load1)}`,
      `- Whole machine CPU: ${loadStat((load) => load.machineCpuPct)}%`,
      `- pi-gui CPU: ${loadStat((load) => load.appCpuPct)}%`,
      `- Other programs CPU: ${loadStat((load) => load.otherCpuPct)}%`,
    ].join("\n"),
  ].join("\n\n");
}

function medianLoopDelay(analyses: readonly RunAnalysis[]): string {
  const stat = (pick: (loop: LagSummaryRecord["loopDelay"]) => number) =>
    formatNumber(
      median(
        analyses.map((entry) =>
          entry.mainSummaries.length
            ? median(entry.mainSummaries.map((s) => pick(s.loopDelay)))
            : 0,
        ),
      ),
    );
  return `Event-loop delay in main (median of runs): p50 ${stat((l) => l.p50)} ms, p99 ${stat((l) => l.p99)} ms, max ${stat((l) => l.max)} ms`;
}

function medianBusiest(
  analyses: readonly RunAnalysis[],
  pick: (entry: RunAnalysis) => ProcessAnalysis,
): string {
  const names = new Set(analyses.flatMap((entry) => pick(entry).busiest.map((item) => item.name)));
  const rows = [...names]
    .map((name) => {
      const found = analyses.map(
        (entry) =>
          pick(entry).busiest.find((item) => item.name === name) ?? { calls: 0, total: 0, max: 0 },
      );
      return {
        name,
        calls: median(found.map((item) => item.calls)),
        total: median(found.map((item) => item.total)),
        max: median(found.map((item) => item.max)),
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, TOP_SECTIONS)
    .map((item) => [
      item.name,
      formatNumber(item.calls),
      formatNumber(item.total),
      formatNumber(item.max),
    ]);
  return rows.length
    ? table(["Section", "Calls", "Total ms", "Max ms"], rows)
    : "No section time recorded.";
}

function medianFrames(analyses: readonly RunAnalysis[]): string {
  const rows = [
    ["Slow frames", medianOf(analyses, (e) => e.frames.length)],
    ["Total ms", medianOf(analyses, (e) => sum(e.frames.map((f) => f.duration)))],
    ["Script ms", medianOf(analyses, (e) => sum(e.frames.map((f) => f.script)))],
    ["Style and layout ms", medianOf(analyses, (e) => sum(e.frames.map((f) => f.styleLayout)))],
  ];
  return ["## Slow frames (median of runs)", table(["Measure", "Value"], rows)].join("\n\n");
}

function medianInteractions(analyses: readonly RunAnalysis[]): string {
  const keys = [
    ...new Set(
      analyses.flatMap((entry) => entry.interactions.map((i) => `${i.name} on ${i.target}`)),
    ),
  ].sort();
  if (keys.length === 0) {
    return "## Slow interactions (median of runs)\n\nNo key presses, clicks or hovers of 100 ms or more.";
  }
  const rows = keys.map((key) => {
    const per = analyses.map((entry) =>
      entry.interactions.filter((i) => `${i.name} on ${i.target}` === key),
    );
    const across = (pick: (items: LagInteractionRecord[]) => number) =>
      formatNumber(median(per.map(pick)));
    return [
      key,
      across((items) => items.length),
      across((items) => median(items.map((i) => i.duration))),
      across((items) => Math.max(0, ...items.map((i) => i.duration))),
      across((items) => Math.max(0, ...items.map((i) => i.inputDelay))),
      across((items) => Math.max(0, ...items.map((i) => i.processing))),
    ];
  });
  return ["## Slow interactions (median of runs)", table(INTERACTION_HEADER, rows)].join("\n\n");
}

function multiReport(analyses: readonly RunAnalysis[], header: readonly string[]): string {
  return [
    ...header,
    "## Runs",
    runRows(analyses),
    "## Extensions",
    analyses
      .map(
        (entry) => `- ${entry.run.name}: ${entry.run.workload?.extensions?.join(", ") || "none"}`,
      )
      .join("\n"),
    medianCalmBusy(analyses),
    medianLoad(analyses),
    "## Main process (median of runs)",
    medianLoopDelay(analyses),
    ...medianGcLine(analyses),
    "### Largest sources of lag",
    sourcesTable(medianSources(analyses, (entry) => entry.main)),
    "### Busiest sections",
    medianBusiest(analyses, (entry) => entry.main),
    "## Renderer (median of runs)",
    "### Largest sources of lag",
    sourcesTable(medianSources(analyses, (entry) => entry.renderer)),
    "### Busiest sections",
    medianBusiest(analyses, (entry) => entry.renderer),
    medianFrames(analyses),
    medianInteractions(analyses),
    typingAndHoverSection(analyses),
    ...(analyses.some((entry) => entry.phases.length > 0) ? [phaseSection(analyses)] : []),
  ].join("\n\n");
}

/** The markdown report for one recording, or for several runs with medians. */
export function renderLagReport(runs: readonly ReportRun[]): string {
  if (runs.length === 0) throw new Error("No recordings to report on");
  const analyses = runs.map(analyze);
  const header = ["# pi-gui lag report", overheadLine(analyses)];
  if (analyses.some((entry) => entry.noisy)) header.push("Noisy: the machine was busy");
  const first = analyses[0];
  const withRows = analyses.length > 1 || analyses.some((entry) => entry.run.workload);
  const text = withRows || !first ? multiReport(analyses, header) : singleReport(first, header);
  return `${text}\n`;
}
