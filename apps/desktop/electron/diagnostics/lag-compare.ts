import {
  analyze,
  formatNumber,
  formatPct,
  median,
  medianSources,
  plural,
  type ProcessAnalysis,
  type ReportRun,
  type RunAnalysis,
  type SourceStats,
  table,
  UNTAGGED,
} from "./lag-report";

export interface CompareSide {
  readonly name: string;
  readonly runs: readonly ReportRun[];
}

const NO_STATS: SourceStats = { blocks: 0, total: 0, p50: 0, p95: 0, max: 0 };

function change(before: number, after: number): string {
  const diff = after - before;
  if (diff === 0) return "0";
  const sign = diff > 0 ? "+" : "";
  const text = `${sign}${formatNumber(diff)}`;
  if (before === 0) return text;
  return `${text}, ${sign}${formatPct((diff / before) * 100)}`;
}

const cell = (before: number, after: number) =>
  `${formatNumber(before)} -> ${formatNumber(after)} (${change(before, after)})`;

const tableText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r\n|\r|\n/g, " ");

const status = (inBefore: boolean, inAfter: boolean) =>
  !inBefore ? "new" : !inAfter ? "gone" : "";

const interactionKey = (entry: { name: string; target: string }) =>
  `${entry.name} on ${entry.target}`;

interface InteractionValue {
  readonly count: number;
  readonly p50: number;
}

function interactionValues(analyses: readonly RunAnalysis[]): Map<string, InteractionValue> {
  const keys = new Set(analyses.flatMap((entry) => entry.interactions.map(interactionKey)));
  const result = new Map<string, InteractionValue>();
  for (const key of keys) {
    const per = analyses.map((entry) =>
      entry.interactions.filter((item) => interactionKey(item) === key),
    );
    result.set(key, {
      count: median(per.map((items) => items.length)),
      p50: median(per.map((items) => median(items.map((item) => item.duration)))),
    });
  }
  return result;
}

function tagSection(
  title: string,
  analysesBefore: readonly RunAnalysis[],
  analysesAfter: readonly RunAnalysis[],
  pick: (entry: RunAnalysis) => ProcessAnalysis,
): string {
  const before = medianSources(analysesBefore, pick);
  const after = medianSources(analysesAfter, pick);
  const untagged = (map: Map<string, SourceStats>) => map.get(UNTAGGED)?.total ?? 0;
  const untaggedLine = `Untagged: ${formatNumber(untagged(before))} -> ${formatNumber(untagged(after))} ms (${change(untagged(before), untagged(after))})`;
  const tags = [...new Set([...before.keys(), ...after.keys()])];
  const total = (tag: string) =>
    Math.max((before.get(tag) ?? NO_STATS).total, (after.get(tag) ?? NO_STATS).total);
  tags.sort((a, b) => total(b) - total(a) || a.localeCompare(b));
  const body =
    tags.length === 0
      ? "No blocks recorded on either side."
      : table(
          ["Tag", "Status", "Count", "Total ms", "p95 ms", "Max ms"],
          tags.map((tag) => {
            const b = before.get(tag) ?? NO_STATS;
            const a = after.get(tag) ?? NO_STATS;
            return [
              tableText(tag),
              status(before.has(tag), after.has(tag)),
              cell(b.blocks, a.blocks),
              cell(b.total, a.total),
              cell(b.p95, a.p95),
              cell(b.max, a.max),
            ];
          }),
        );
  return [title, untaggedLine, body].join("\n\n");
}

function interactionSection(
  analysesBefore: readonly RunAnalysis[],
  analysesAfter: readonly RunAnalysis[],
): string {
  const before = interactionValues(analysesBefore);
  const after = interactionValues(analysesAfter);
  const keys = [...new Set([...before.keys(), ...after.keys()])];
  if (keys.length === 0) {
    return "## Slow interactions\n\nNo key presses or clicks of 100 ms or more on either side.";
  }
  const none: InteractionValue = { count: 0, p50: 0 };
  const count = (key: string) =>
    Math.max((before.get(key) ?? none).count, (after.get(key) ?? none).count);
  keys.sort((a, b) => count(b) - count(a) || a.localeCompare(b));
  const rows = keys.map((key) => {
    const b = before.get(key) ?? none;
    const a = after.get(key) ?? none;
    return [
      tableText(key),
      status(before.has(key), after.has(key)),
      cell(b.count, a.count),
      cell(b.p50, a.p50),
    ];
  });
  return ["## Slow interactions", table(["Interaction", "Status", "Count", "p50 ms"], rows)].join(
    "\n\n",
  );
}

function sideLine(label: string, side: CompareSide): string {
  const workload = side.runs[0]?.workload;
  return `- ${label}: ${side.name} (label ${workload?.label ?? "-"}, commit ${workload?.commit ?? "-"}, ${plural(side.runs.length, "run")})`;
}

export function renderLagCompare(before: CompareSide, after: CompareSide): string {
  for (const side of [before, after]) {
    if (side.runs.length === 0) throw new Error(`${side.name} has no runs`);
  }
  const b = before.runs.map(analyze);
  const a = after.runs.map(analyze);
  const noisySides = [
    ...(b.some((entry) => entry.noisy) ? ["before"] : []),
    ...(a.some((entry) => entry.noisy) ? ["after"] : []),
  ];
  const medianOf = (analyses: readonly RunAnalysis[], pick: (entry: RunAnalysis) => number) =>
    median(analyses.map(pick));
  const totalRow = (name: string, pick: (entry: RunAnalysis) => number) => {
    const x = medianOf(b, pick);
    const y = medianOf(a, pick);
    return [name, formatNumber(x), formatNumber(y), change(x, y)];
  };
  return `${[
    "# pi-gui lag comparison",
    [sideLine("Before", before), sideLine("After", after)].join("\n"),
    "Each value is the median of a side's runs.",
    ...(noisySides.length > 0
      ? [
          `Noisy: the machine was busy during the ${noisySides.join(" and ")} runs. This comparison is unreliable.`,
        ]
      : []),
    [
      "## Totals",
      table(
        ["Measure", "Before", "After", "Change"],
        [
          totalRow("Main blocked ms", (entry) => entry.main.total),
          totalRow("Renderer blocked ms", (entry) => entry.renderer.total),
          totalRow("Slow interactions", (entry) => entry.interactions.length),
        ],
      ),
    ].join("\n\n"),
    tagSection("## Main process", b, a, (entry) => entry.main),
    tagSection("## Renderer", b, a, (entry) => entry.renderer),
    interactionSection(b, a),
  ].join("\n\n")}\n`;
}
