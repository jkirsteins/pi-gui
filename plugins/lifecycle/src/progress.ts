import type { Exec } from "./exec.ts";
import { findChangeDir } from "./gates.ts";
import { readLedger, type CheckRun } from "./ledger.ts";
import { parseChange } from "./spec.ts";
import { STAGES, stageLabel } from "./stages.ts";
import type { TaskState } from "./state.ts";

export const PROGRESS_REFRESH_MS = 60000;

export interface ProgressFacts {
  stageEnteredAt?: number;
  gateTries: number[];
  lastCommitAt?: number;
  scenarios?: {
    passing: number;
    total: number;
    unchecked: number;
    newestAt?: number;
    known: boolean;
  };
  repeatFailures: { name: string; trees: number }[];
  newestRunAt?: number;
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** Trees never change, so whether two of them differ only under openspec/ is cached. */
const sameCodeCache = new Map<string, boolean>();

const OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

async function sameCode(root: string, a: string, b: string, exec: Exec): Promise<boolean> {
  if (!OBJECT_ID.test(a) || !OBJECT_ID.test(b)) return false;
  if (a === b) return true;
  const key = `${a}:${b}`;
  const cached = sameCodeCache.get(key);
  if (cached !== undefined) return cached;
  const diff = await exec("git", ["diff", "--quiet", a, b, "--", ".", ":(exclude)openspec"], {
    cwd: root,
  });
  if (diff.code === 0 || diff.code === 1) sameCodeCache.set(key, diff.code === 0);
  return diff.code === 0;
}

const max = (values: (number | undefined)[]): number | undefined => {
  const known = values.filter((v): v is number => v !== undefined);
  return known.length > 0 ? Math.max(...known) : undefined;
};

/** The only part that reads files and runs git. It never runs a scenario check. */
export async function readProgressFacts(
  root: string,
  state: TaskState,
  exec: Exec,
): Promise<ProgressFacts> {
  const facts: ProgressFacts = {
    ...(state.stageEnteredAt !== undefined ? { stageEnteredAt: state.stageEnteredAt } : {}),
    gateTries: state.gateTries ?? [],
    repeatFailures: [],
  };
  const commit = await exec("git", ["log", "-1", "--format=%ct", "HEAD"], { cwd: root });
  const seconds = Number(commit.stdout.trim());
  if (commit.code === 0 && commit.stdout.trim() !== "" && Number.isFinite(seconds))
    facts.lastCommitAt = seconds * 1000;

  const ledger = readLedger(root);
  facts.newestRunAt = max(ledger.map((r) => r.at));

  if (state.kind === "plan" || !state.change) return facts;
  if (STAGES.indexOf(state.stage) < STAGES.indexOf("build")) return facts;
  const dir = findChangeDir(root, state.change);
  if (!dir) return facts;
  const scenarios = parseChange(dir).requirements.flatMap((r) => r.scenarios);
  if (scenarios.length === 0) return facts;

  const head = await exec("git", ["rev-parse", "HEAD^{tree}"], { cwd: root });
  const tree = head.code === 0 ? head.stdout.trim() : "";
  const counting = new Map<string, CheckRun[]>();
  for (const command of new Set(scenarios.map((s) => s.verifiedBy))) {
    if (!command) continue;
    const runs: CheckRun[] = [];
    if (tree)
      for (const run of ledger.filter((r) => r.command === command))
        if (await sameCode(root, run.tree, tree, exec)) runs.push(run);
    counting.set(command, runs);
  }
  let passing = 0;
  let checked = 0;
  const times: (number | undefined)[] = [];
  for (const s of scenarios) {
    const newest = s.verifiedBy ? counting.get(s.verifiedBy)?.at(-1) : undefined;
    if (!newest) continue;
    checked += 1;
    if (newest.exitCode === 0) passing += 1;
  }
  for (const runs of counting.values()) for (const r of runs) times.push(r.at);
  facts.scenarios = {
    passing,
    total: scenarios.length,
    unchecked: scenarios.length - checked,
    ...(max(times) !== undefined ? { newestAt: max(times) } : {}),
    known: checked > 0,
  };

  const seen = new Set<string>();
  for (const s of scenarios) {
    if (!s.verifiedBy || seen.has(s.verifiedBy)) continue;
    seen.add(s.verifiedBy);
    const runs = ledger.filter((r) => r.command === s.verifiedBy);
    const lastPass = runs.map((r) => r.exitCode === 0).lastIndexOf(true);
    const trees = new Set(
      runs
        .slice(lastPass + 1)
        .filter((r) => r.exitCode !== 0)
        .map((r) => r.tree),
    );
    if (trees.size >= 3) facts.repeatFailures.push({ name: s.name, trees: trees.size });
  }
  return facts;
}

function quietAt(facts: ProgressFacts): number | undefined {
  return max([facts.stageEnteredAt, max(facts.gateTries), facts.newestRunAt, facts.lastCommitAt]);
}

export function loopText(facts: ProgressFacts): string | undefined {
  const [first, ...others] = facts.repeatFailures;
  if (!first) return undefined;
  return `Failed on ${first.trees} code versions, no pass since: ${first.name}${others.length > 0 ? ` (+${others.length} more)` : ""}`;
}

/** Pure: the short form for the sidebar (no stage) or the epic panel (with stage). */
export function progressShort(
  state: TaskState,
  facts: ProgressFacts,
  now: number,
  withStage: boolean,
): string {
  const age = (at: number) => formatDuration(now - at);
  const parts: string[] = [];
  const inStage = facts.stageEnteredAt !== undefined ? age(facts.stageEnteredAt) : undefined;
  if (withStage)
    parts.push(inStage ? `${stageLabel(state.stage)} ${inStage}` : stageLabel(state.stage));
  else if (inStage) parts.push(inStage);
  const s = facts.scenarios;
  if (s && state.kind !== "plan" && STAGES.indexOf(state.stage) >= STAGES.indexOf("build"))
    parts.push(s.known ? `${s.passing}/${s.total} pass` : "not checked yet");
  if (facts.lastCommitAt !== undefined) parts.push(`commit ${age(facts.lastCommitAt)} ago`);
  const newest = quietAt(facts);
  if (newest !== undefined) parts.push(`quiet ${age(newest)}`);
  return parts.join(" - ");
}

/** Pure: one line from the facts. Quiet time is a plain fact, never a warning. */
export function progressLine(state: TaskState, facts: ProgressFacts, now: number): string {
  const age = (at: number) => formatDuration(now - at);
  const parts: string[] = [
    `Stage: ${stageLabel(state.stage)}${facts.stageEnteredAt !== undefined ? ` ${age(facts.stageEnteredAt)}` : ""}`,
  ];
  const s = facts.scenarios;
  if (s && STAGES.indexOf(state.stage) >= STAGES.indexOf("build")) {
    if (!s.known) parts.push("Scenarios not known yet");
    else
      parts.push(
        `Scenarios ${s.passing}/${s.total} pass${s.unchecked > 0 ? `, ${s.unchecked} not checked` : ""} (${
          s.newestAt !== undefined ? `${age(s.newestAt)} ago` : "age not known"
        })`,
      );
  }
  if (facts.lastCommitAt !== undefined) parts.push(`Last commit ${age(facts.lastCommitAt)} ago`);
  parts.push(`Gate tries ${facts.gateTries.length}`);
  const newest = quietAt(facts);
  if (newest !== undefined) parts.push(`Quiet ${age(newest)}`);
  const loop = loopText(facts);
  if (loop) parts.push(loop);
  return parts.join(" | ");
}
