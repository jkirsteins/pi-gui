import {
  LAG_PROBE_OVERHEAD_BUDGET_PCT,
  type LagBlockRecord,
  type LagFrameRecord,
  type LagInteractionRecord,
  type LagLoadRecord,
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
  /** The load sample taken just before the run. */
  readonly loadSample?: { readonly busy: boolean; readonly otherCpuPct?: number };
}

export interface ReportRun {
  readonly name: string;
  readonly records: readonly LagRecord[];
  readonly workload?: WorkloadInfo;
}

const TOP_SOURCES = 15;
const TOP_SECTIONS = 10;
const UNTAGGED = "(untagged)";

interface SourceStats {
  readonly blocks: number;
  readonly total: number;
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
}

interface ProcessAnalysis {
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

interface RunAnalysis {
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

const median = (values: readonly number[]) => percentile(values, 0.5);

function formatNumber(value: number): string {
  const rounded = Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return String(rounded);
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const formatPct = (value: number) => `${(Math.round(value * 10) / 10).toFixed(1)}%`;

function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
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
function overheadPct(summaries: readonly LagSummaryRecord[], sectionCostNs: number): number {
  const byWindow = new Map<number, { cost: number; interval: number }>();
  for (const summary of summaries) {
    const key = summary.windowId ?? -1;
    const slot = byWindow.get(key) ?? { cost: 0, interval: 0 };
    slot.cost += summary.probeMs + (summary.sectionCalls * sectionCostNs) / 1e6;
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

function analyze(run: ReportRun): RunAnalysis {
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

function interactionsSection(entry: RunAnalysis): string {
  if (entry.interactions.length === 0) {
    return "## Slow interactions\n\nNo key presses or clicks of 100 ms or more.";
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
  return [
    "## Slow interactions",
    table(["Event", "Count", "p50 ms", "Max ms", "Max input delay ms", "Max processing ms"], rows),
  ].join("\n\n");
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
    loadSection(entry),
    processSection("Main process", entry.main, [loopDelayLine(entry)]),
    processSection("Renderer", entry.renderer),
    framesSection(entry),
    interactionsSection(entry),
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

function medianSources(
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

function multiReport(analyses: readonly RunAnalysis[], header: readonly string[]): string {
  return [
    ...header,
    "## Runs",
    runRows(analyses),
    "## Main process (median of runs)",
    sourcesTable(medianSources(analyses, (entry) => entry.main)),
    "## Renderer (median of runs)",
    sourcesTable(medianSources(analyses, (entry) => entry.renderer)),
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
