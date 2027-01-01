import type { Exec } from "./exec.ts";
import { sessionName } from "./roles.ts";
import type { Stage } from "./stages.ts";
import { readState, writeState } from "./state.ts";

const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

/**
 * `gh pr view` has no field for required checks. A check blocks when GitHub marks it `isRequired`;
 * the required names come from three sources, none of which is complete for every repository.
 */
const CHECKS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$endCursor:String){
  repository(owner:$owner,name:$name){pullRequest(number:$number){
    state isDraft mergeable baseRefName headRefOid
    baseRef{
      branchProtectionRule{requiredStatusCheckContexts}
      refUpdateRule{requiredStatusCheckContexts}
      rules(first:100){pageInfo{hasNextPage} nodes{type parameters{... on RequiredStatusChecksParameters{requiredStatusChecks{context}}}}}
    }
    statusCheckRollup{contexts(first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{
      __typename
      ... on CheckRun{name status conclusion detailsUrl isRequired(pullRequestNumber:$number)}
      ... on StatusContext{context state isRequired(pullRequestNumber:$number)}
    }}}
  }}
}`;

/** The `gh` arguments that read a pull request and its checks, all pages in one array. */
export function checksArgs(repository: string, pr: number): string[] {
  const [owner = "", name = ""] = repository.split("/");
  return [
    "api",
    "graphql",
    "--paginate",
    "--slurp",
    "-f",
    `query=${CHECKS_QUERY}`,
    "-f",
    `owner=${owner}`,
    "-f",
    `name=${name}`,
    "-F",
    `number=${pr}`,
  ];
}

interface Check {
  status?: unknown;
  conclusion?: unknown;
  state?: unknown;
  name?: unknown;
  context?: unknown;
  detailsUrl?: unknown;
  isRequired?: unknown;
}

export interface ChecksOutcome {
  result: "passed" | "failed" | "pending";
  failed: { name: string; runId?: string; url?: string }[];
  /** The required checks of the head commit, with the ones GitHub has not reported. */
  total: number;
  /** The required checks that ended, passed or not. */
  done: number;
  /** Required names with no reported check. */
  missing: string[];
  /** The names of the required checks that did not end, the missing ones included. */
  unfinished: string[];
}

export interface PrChecks {
  state: string;
  isDraft: boolean;
  mergeable: string;
  base?: string;
  head?: string;
  outcome: ChecksOutcome;
}

const nameOf = (check: Check): string => {
  const name = typeof check.state === "string" ? check.context : check.name;
  return typeof name === "string" ? name : "check";
};

function outcomeOf(checks: readonly Check[], required: readonly string[]): ChecksOutcome {
  const blocking = checks.filter((check) => check.isRequired === true);
  const reported = new Set(blocking.map(nameOf));
  const missing = required.filter((name) => !reported.has(name));
  const failed: ChecksOutcome["failed"] = [];
  const unfinished: string[] = [];
  let done = 0;
  for (const check of blocking) {
    // A commit status carries `state`; a check run carries `status` and `conclusion`.
    const state = typeof check.state === "string" ? check.state : undefined;
    const ended = state
      ? state !== "PENDING" && state !== "EXPECTED"
      : check.status === "COMPLETED";
    if (!ended) {
      unfinished.push(nameOf(check));
      continue;
    }
    done++;
    const result = state ?? check.conclusion;
    if (typeof result === "string" && PASSED.has(result)) continue;
    const url = typeof check.detailsUrl === "string" ? check.detailsUrl : undefined;
    const runId = url ? /\/actions\/runs\/(\d+)(?:\/|$)/.exec(url)?.[1] : undefined;
    failed.push({ name: nameOf(check), ...(runId ? { runId } : {}), ...(url ? { url } : {}) });
  }
  unfinished.push(...missing);
  return {
    result: failed.length > 0 ? "failed" : unfinished.length > 0 ? "pending" : "passed",
    failed,
    total: blocking.length + missing.length,
    done,
    missing,
    unfinished,
  };
}

const unknownChecks = (): ChecksOutcome => ({
  result: "pending",
  failed: [],
  total: 0,
  done: 0,
  missing: [],
  unfinished: [],
});

interface BaseRef {
  branchProtectionRule?: { requiredStatusCheckContexts?: unknown } | null;
  refUpdateRule?: { requiredStatusCheckContexts?: unknown } | null;
  rules?: {
    pageInfo?: { hasNextPage?: unknown };
    nodes?: {
      type?: unknown;
      parameters?: { requiredStatusChecks?: { context?: unknown }[] } | null;
    }[];
  };
}

/** Undefined when the rules cannot be read in full. */
function requiredNames(base: BaseRef): string[] | undefined {
  if (base.rules?.pageInfo?.hasNextPage === true) return undefined;
  const rules = (base.rules?.nodes ?? []).filter((rule) => rule.type === "REQUIRED_STATUS_CHECKS");
  if (rules.some((rule) => !Array.isArray(rule.parameters?.requiredStatusChecks))) return undefined;
  const names = [
    base.branchProtectionRule?.requiredStatusCheckContexts,
    base.refUpdateRule?.requiredStatusCheckContexts,
    ...rules.map((rule) => rule.parameters?.requiredStatusChecks?.map((check) => check.context)),
  ];
  return [
    ...new Set(
      names.flatMap((list) =>
        Array.isArray(list) ? list.filter((name): name is string => typeof name === "string") : [],
      ),
    ),
  ];
}

interface Page {
  data?: {
    repository?: {
      pullRequest?: {
        state?: unknown;
        isDraft?: unknown;
        mergeable?: unknown;
        baseRefName?: unknown;
        headRefOid?: unknown;
        baseRef?: BaseRef | null;
        statusCheckRollup?: { contexts?: { nodes?: Check[] } } | null;
      } | null;
    } | null;
  };
}

/**
 * Reads the output of `checksArgs`; undefined when there is no pull request in it. Without the base
 * branch the requirements are unknown, so the checks do not pass.
 */
export function readPr(json: string): PrChecks | undefined {
  try {
    const pages = JSON.parse(json) as Page[];
    const pulls = pages.map((page) => page.data?.repository?.pullRequest);
    const first = pulls[0];
    if (!first || typeof first.state !== "string" || pulls.some((pull) => !pull)) return undefined;
    const base =
      typeof first.baseRefName === "string" && first.baseRefName ? first.baseRefName : undefined;
    const checks = pulls.flatMap((pull) => pull?.statusCheckRollup?.contexts?.nodes ?? []);
    const lists = pulls.map((pull) => (pull?.baseRef ? requiredNames(pull.baseRef) : undefined));
    const names = lists.every((list) => list !== undefined)
      ? [...new Set(lists.flat())]
      : undefined;
    const oneHead = pulls.every((pull) => pull?.headRefOid === first.headRefOid);
    return {
      state: first.state,
      isDraft: first.isDraft !== false,
      mergeable: typeof first.mergeable === "string" ? first.mergeable : "UNKNOWN",
      ...(base ? { base } : {}),
      ...(typeof first.headRefOid === "string" && first.headRefOid
        ? { head: first.headRefOid }
        : {}),
      outcome: base && names && oneHead ? outcomeOf(checks, names) : unknownChecks(),
    };
  } catch {
    return undefined;
  }
}

/**
 * A branch that is behind its base or conflicts with it is still ready: the merge queue updates it,
 * at the head.
 */
export function isMergeReady(json: string): boolean {
  const pr = readPr(json);
  return pr?.state === "OPEN" && !pr.isDraft && pr.outcome.result === "passed";
}

/** True when the pull request is open and not a draft, whatever its checks say. */
export function isOpenForMerge(json: string): boolean {
  try {
    const pr = JSON.parse(json) as { state?: unknown; isDraft?: unknown } | null;
    return pr?.state === "OPEN" && pr.isDraft === false;
  } catch {
    return false;
  }
}

/** True when the pull request is open, a required check is still pending and none failed. */
export function isCiPending(json: string): boolean {
  const pr = readPr(json);
  return (
    pr?.state === "OPEN" && pr.outcome.result === "pending" && pr.outcome.unfinished.length > 0
  );
}

/** Waiting for CI on a head that conflicts, where GitHub may start no check at all. */
export function isConflictPending(json: string): boolean {
  const pr = readPr(json);
  return isCiPending(json) && pr?.mergeable === "CONFLICTING" && !pr.isDraft;
}

/** The state of the pull request's required checks. */
export function checksOf(json: string): ChecksOutcome {
  return readPr(json)?.outcome ?? unknownChecks();
}

/** Reads the pull request number from `gh pr view --json number,...` output. */
function prNumber(json: string): number | undefined {
  try {
    const value = (JSON.parse(json) as { number?: unknown } | null)?.number;
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The open pull request of `gh pr view` output, whose checks are worth reading. */
function prOf(json: string): { repository: string; number: number } | undefined {
  const number = prNumber(json);
  const { url } = prStrings(json);
  const repository = url
    ? /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/\d+/.exec(url)?.[1]
    : undefined;
  try {
    const state = (JSON.parse(json) as { state?: unknown } | null)?.state;
    return state === "OPEN" && number && repository ? { repository, number } : undefined;
  } catch {
    return undefined;
  }
}

function prStrings(json: string): { url?: string; base?: string } {
  try {
    const pr = JSON.parse(json) as { url?: unknown; baseRefName?: unknown } | null;
    return {
      ...(typeof pr?.url === "string" && pr.url ? { url: pr.url } : {}),
      ...(typeof pr?.baseRefName === "string" && pr.baseRefName ? { base: pr.baseRefName } : {}),
    };
  } catch {
    return {};
  }
}

export interface MergeReadiness {
  /** The lead's name for this stage and readiness. */
  name: string;
  /** Checked only in monitor; false in other stages. */
  ready: boolean;
  /** Conflicts with its base while a required check is pending and none failed. */
  conflictPending?: true;
  /** Open and not a draft: an approved merge can wait in the merge queue. False outside monitor. */
  open: boolean;
  /** The pull request's number, when `gh` was asked and printed one. */
  number?: number;
  /** The pull request's web address and base branch, when `gh` printed them. */
  url?: string;
  base?: string;
}

/**
 * Re-checks the task's pull request in the monitor stage, stores the result, and returns the
 * lead's name with the readiness and pull request number. Other stages never call `gh`.
 */
export async function refreshMergeReady(
  root: string,
  task: string,
  stage: Stage,
  exec: Exec,
  isCurrent: () => boolean = () => true,
): Promise<MergeReadiness> {
  const state = readState(root) ?? { stage };
  if (stage !== "monitor") {
    const name = sessionName(
      "lead",
      task,
      stage,
      state.backlogTask,
      state.mergeReady,
      undefined,
      state.ciPending,
    );
    return { name, ready: false, open: false };
  }
  const result = await exec(
    "gh",
    ["pr", "view", "--json", "number,state,isDraft,url,baseRefName"],
    {
      cwd: root,
      timeoutMs: 30_000,
    },
  );
  const found = result.code === 0 ? prOf(result.stdout) : undefined;
  const checks = found
    ? await exec("gh", checksArgs(found.repository, found.number), {
        cwd: root,
        timeoutMs: 30_000,
      })
    : undefined;
  const ready = checks?.code === 0 && isMergeReady(checks.stdout);
  const ciPending = checks?.code === 0 && isCiPending(checks.stdout);
  const conflictPending = checks?.code === 0 && isConflictPending(checks.stdout);
  // Read again: set_stage may have written the state while `gh` ran.
  const latest = readState(root) ?? state;
  // The task left monitor while `gh` ran: this result no longer applies.
  if (latest.stage !== "monitor" || !isCurrent()) {
    const name = sessionName(
      "lead",
      latest.taskName ?? task,
      latest.stage,
      latest.backlogTask,
      latest.mergeReady,
      latest.outcome,
      latest.ciPending,
    );
    return { name, ready: false, open: false };
  }
  if (latest.mergeReady !== ready || latest.ciPending !== ciPending) {
    writeState(root, { ...latest, mergeReady: ready, ciPending });
  }
  const number = result.code === 0 ? prNumber(result.stdout) : undefined;
  return {
    name: sessionName(
      "lead",
      latest.taskName ?? task,
      stage,
      latest.backlogTask,
      ready,
      undefined,
      ciPending,
    ),
    ready,
    ...(conflictPending ? { conflictPending } : {}),
    open: result.code === 0 && isOpenForMerge(result.stdout),
    ...(number === undefined ? {} : { number }),
    ...(result.code === 0 ? prStrings(result.stdout) : {}),
  };
}
