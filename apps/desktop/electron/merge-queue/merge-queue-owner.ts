import { randomUUID } from "node:crypto";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  EJECTS_TO_PAUSE,
  MERGED_HISTORY_MAX,
  mergeLaneId,
  mergeLaneLabel,
  mergeQueueViews,
  shownTitle,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
  type MergeQueueFix,
  type MergeQueueMergedRecord,
  type MergeQueueStep,
  type MergeQueueLaneView,
} from "../../contracts/merge-queue";
import type { CheckRetry } from "../../../../plugins/lifecycle/src/check-retries";
import { checksArgs, readPr, type PrChecks } from "../../../../plugins/lifecycle/src/merge-ready";
import { parsePullRequestUrl } from "../pull-requests/created-urls";
import type { MergeQueueFile } from "./merge-queue-store";

/** Runs `gh` with the arguments and resolves to its output; rejects when it fails. */
export type GhRunner = (args: readonly string[]) => Promise<string>;

export interface MergeQueueHost {
  /** The saved queue; rejects when the file does not decode. */
  load(): Promise<MergeQueueFile>;
  save(file: MergeQueueFile): Promise<void>;
  /** Publishes the lanes as the window shows them, and the last merges, newest first. */
  publish(lanes: readonly MergeQueueLaneView[], merged: readonly MergeQueueMergedRecord[]): void;
  threadTitle(ref: SessionRef): string;
  /** The thread's worktree, for the task state. */
  workspacePath(workspaceId: string): string | undefined;
  /** No such thread, or archived. */
  isArchived(ref: SessionRef): boolean;
  isArchiving(ref: SessionRef): boolean;
  /** The stage and the merge approval's pull request in the lead's task state; none when unreadable. */
  taskOf(path: string): { readonly stage?: string; readonly approvedPr?: number };
  /** The checks the task's PR Babysitter will start a new run for, by name. */
  retriesOf(path: string): ReadonlyMap<string, CheckRetry>;
  /** Queues a message for the lead; an idle lead starts a run. */
  deliver(ref: SessionRef, text: string): Promise<void>;
  /** Runs an extension command in the lead, with no model turn. */
  runCommand(ref: SessionRef, command: string): Promise<void>;
  /** The user is told the task left the head. */
  notifyEject(ref: SessionRef, reason: string): void;
}

export interface MergeQueueOptions {
  readonly gh: GhRunner;
  /** Epoch milliseconds. */
  readonly now?: () => number;
}

const MINUTE = 60_000;
const UPDATE_LIMIT = 30 * MINUTE;
const CHECKS_LIMIT = 60 * MINUTE;
const MERGE_LIMIT = 30 * MINUTE;

const FIX_TEXT: Record<MergeQueueFix, string> = {
  ci: "CI",
  update: "the update with base",
  merge: "the merge",
};

const isReady = (pr: PrChecks | undefined): boolean =>
  pr?.state === "OPEN" && !pr.isDraft && pr.outcome.result === "passed";

const refOf = (entry: MergeQueueEntryRecord): SessionRef => ({
  workspaceId: entry.workspaceId,
  sessionId: entry.sessionId,
});

export function updateMessage(entry: MergeQueueEntryRecord): string {
  return `PR #${entry.pr} is at the head of the merge queue for ${entry.repository} into ${entry.base}. Bring it up to date now: have the PR Babysitter merge origin/${entry.base} into the branch (never rebase, never force-push), resolve any conflicts and push. Run no local checks: CI on the pushed commit is the check. A behaviour fix goes to the implementer. Tell the user in this thread which conflicts were fixed. Do not merge yet: pi-gui tells you when CI passed. Time limit: 30 minutes, then the task leaves the head and you finish this update outside the lane's order.`;
}

export function mergeMessage(entry: MergeQueueEntryRecord, head: string, baseTip: string): string {
  return `PR #${entry.pr} is at the head of the merge queue for ${entry.repository} into ${entry.base}, and the required checks passed on commit ${head} with ${entry.base} at ${baseTip}. Merge it now:
1. Stop the PR Babysitter with stop_child_thread unless it is idle.
2. Run \`gh pr view ${entry.pr} --json baseRefName --jq .baseRefName\`. If it does not print ${entry.base}, do not merge; pi-gui sends you the next step.
3. Run \`git ls-remote origin refs/heads/${entry.base}\`. If it does not print ${baseTip}, do not merge; pi-gui sends you the next step.
4. Run \`gh pr merge ${entry.pr} --merge --match-head-commit ${head}\`. If it fails, do not retry; pi-gui sends you the next step.
5. Do the rest of the Merge section's steps.
Time limit: 30 minutes, then the task leaves the head and is fixed outside the queue.`;
}

export function ejectMessage(
  entry: MergeQueueEntryRecord,
  reason: string,
  fix: MergeQueueFix,
  from: "head" | "line" = "head",
): string {
  const start = `PR #${entry.pr} left the ${from} of the merge queue for ${entry.repository} into ${entry.base}: ${reason}. It stays approved for merge. Do not merge.`;
  // The update is the queue's own request, so it is finished, not fixed some other way.
  if (fix === "update")
    return `${start} Have the PR Babysitter finish the update the queue asked for: merge origin/${entry.base} into the branch (never rebase, never force-push), resolve the conflicts and push. Run no local checks. Do not ask the user to approve again: when the branch no longer conflicts with ${entry.base} and its checks pass, pi-gui puts it back at the end of the queue by itself. When no other task is ready, it goes back to the head as soon as a commit without conflicts is pushed.`;
  return `${start} Have the PR Babysitter fix the cause, or re-run the check when its cause is outside the code (a behaviour fix goes to the implementer). Do not ask the user to approve again: when the pull request is ready again, pi-gui puts it back at the end of the queue by itself. When no other task is ready, it goes back to the head as soon as a new commit is pushed. So have one worker push the complete fix for every failed check in one push: a partial fix goes to the head, fails there and holds up the queue.`;
}

export type LeaveResult = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export function createMergeQueueOwner(host: MergeQueueHost, options: MergeQueueOptions) {
  const now = options.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  let entries: readonly MergeQueueEntryRecord[] = [];
  let lanes: readonly MergeLaneRecord[] = [];
  let merged: readonly MergeQueueMergedRecord[] = [];
  let offReason: string | undefined;
  let chain: Promise<void> = Promise.resolve();
  /** Entries whose leave command is running: no head and no step until it ends. */
  const leaving = new Set<string>();

  const find = (id: string) => entries.find((entry) => entry.id === id);
  const laneOf = (repository: string, base: string) =>
    lanes.find((lane) => lane.repository === repository && lane.base === base);

  function views(): MergeQueueLaneView[] {
    return mergeQueueViews(entries, lanes, (entry) => host.threadTitle(refOf(entry)));
  }

  /** True when the queue file was saved. */
  async function commit(): Promise<boolean> {
    // A lane exists while it has an entry or is paused.
    lanes = lanes.filter(
      (lane) =>
        lane.pausedAt !== undefined ||
        entries.some((entry) => entry.repository === lane.repository && entry.base === lane.base),
    );
    host.publish(views(), merged);
    try {
      await host.save({ entries, lanes, merged });
      return true;
    } catch (error) {
      console.error("[merge-queue] could not save the queue", error);
      return false;
    }
  }

  /** The entry, when it is still queued in `step` and its task still stands behind it. */
  function stillQueued(id: string, step: MergeQueueStep): MergeQueueEntryRecord | undefined {
    const entry = find(id);
    if (!entry || entry.step !== step || leaving.has(id)) return undefined;
    const ref = refOf(entry);
    if (host.isArchived(ref) || host.isArchiving(ref)) return undefined;
    const task = host.taskOf(entry.path);
    return task.stage === "monitor" && task.approvedPr === entry.pr ? entry : undefined;
  }

  const patch = (id: string, change: Partial<MergeQueueEntryRecord>) => {
    entries = entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry));
  };
  const setLane = (repository: string, base: string, change: Partial<MergeLaneRecord>) => {
    const known = laneOf(repository, base);
    lanes = known
      ? lanes.map((lane) => (lane === known ? { ...lane, ...change } : lane))
      : [...lanes, { repository, base, ejectsInRow: 0, ...change }];
  };
  /** A merge or a Resume empties the count, so no eject before it is taken off a later one. */
  const forgetCounted = (repository: string, base: string) => {
    entries = entries.map((entry) =>
      entry.repository === repository && entry.base === base && entry.ejectCounted !== undefined
        ? { ...entry, ejectCounted: undefined }
        : entry,
    );
  };
  const drop = (id: string) => {
    entries = entries.filter((entry) => entry.id !== id);
  };

  /** True when the lead got the message. */
  async function send(entry: MergeQueueEntryRecord, text: string): Promise<boolean> {
    try {
      await host.deliver(refOf(entry), text);
      return true;
    } catch (error) {
      console.error("[merge-queue] could not message a lead", error);
      return false;
    }
  }

  async function sendCommand(ref: SessionRef, command: string): Promise<void> {
    try {
      await host.runCommand(ref, command);
    } catch (error) {
      console.error("[merge-queue] could not run a command in a lead", error);
    }
  }

  /** The failed required checks, when the task's retry records cover every one of them. */
  function retryingOf(
    entry: MergeQueueEntryRecord,
    info: PrChecks | undefined,
  ): readonly string[] | undefined {
    const failed = info?.outcome.failed.map((check) => check.name) ?? [];
    if (!info?.head || failed.length === 0) return undefined;
    const records = host.retriesOf(entry.path);
    return failed.every((name) => records.get(name)?.head === info.head) ? failed : undefined;
  }

  /** Takes a counted eject off the count once its task turns out to wait for a new run only. */
  function applyRetries(entry: MergeQueueEntryRecord, info: PrChecks): void {
    const retrying = retryingOf(entry, info);
    patch(entry.id, { retrying });
    if (!retrying || entry.ejectCounted === undefined || entry.ejectCounted !== info.head) return;
    patch(entry.id, { ejectCounted: undefined });
    const lane = laneOf(entry.repository, entry.base);
    if (!lane) return;
    const ejectsInRow = Math.max(0, lane.ejectsInRow - 1);
    setLane(entry.repository, entry.base, {
      ejectsInRow,
      ...(ejectsInRow < EJECTS_TO_PAUSE ? { pausedAt: undefined } : {}),
    });
  }

  /** How long the required checks of one head commit were seen unfinished, while waiting. */
  function trackPending(entry: MergeQueueEntryRecord, info: PrChecks): void {
    if (entry.step !== "waiting" || !info.head || info.outcome.unfinished.length === 0)
      patch(entry.id, { pendingHead: undefined, pendingSince: undefined });
    else if (entry.pendingHead !== info.head || !entry.pendingSince)
      patch(entry.id, { pendingHead: info.head, pendingSince: iso() });
  }

  const timedOut = (info: PrChecks | undefined, stale: readonly string[] = []) => {
    const names = [...new Set([...(info?.outcome.unfinished ?? []), ...stale])];
    return `CI did not finish within 60 minutes${names.length ? `: ${names.join(", ")}` : ""}`;
  };

  /**
   * A waiting task that holds the base tip cannot pass by itself once a required check failed or
   * did not end in time. It goes to fixing without the lane's head, and without a count: the count
   * is there for heads that fail one after the other.
   */
  async function sendStuckToFixing(
    members: readonly MergeQueueEntryRecord[],
    infos: ReadonlyMap<string, PrChecks>,
  ): Promise<void> {
    let tip: string | undefined;
    for (const candidate of members) {
      if (candidate.step !== "waiting" || leaving.has(candidate.id)) continue;
      const info = infos.get(candidate.id);
      if (!info?.head) continue;
      const failed = info.outcome.failed.map((check) => check.name);
      const late =
        candidate.pendingSince !== undefined &&
        now() - Date.parse(candidate.pendingSince) >= CHECKS_LIMIT;
      if (failed.length === 0 && !late) continue;
      try {
        tip ??= await baseTipOf(candidate.repository, candidate.base);
        if (!(await holdsTip(candidate.repository, tip, info.head))) continue;
      } catch {
        continue;
      }
      const entry = stillQueued(candidate.id, "waiting");
      if (!entry) continue;
      const reason = failed.length
        ? `CI failed on ${info.head.slice(0, 7)}: ${failed.join(", ")}`
        : timedOut(info);
      const retrying = retryingOf(entry, info);
      const before = entry;
      patch(entry.id, {
        step: "fixing",
        fix: "ci",
        failedHead: info.head,
        stepSince: iso(),
        green: false,
        pendingHead: undefined,
        pendingSince: undefined,
        ejectCounted: undefined,
        retrying,
      });
      if (!(await send(entry, ejectMessage(entry, reason, "ci", "line")))) {
        entries = entries.map((e) => (e.id === entry.id && e.step === "fixing" ? before : e));
        continue;
      }
      host.notifyEject(refOf(entry), reason);
    }
  }

  async function eject(
    entry: MergeQueueEntryRecord,
    fix: MergeQueueFix,
    reason: string,
    green: boolean,
    info: PrChecks | undefined,
  ): Promise<void> {
    const {
      testedHead: _head,
      testedBase: _base,
      rerunHead: _rerun,
      rerunJobs: _jobs,
      ejectCounted: _counted,
      retrying: _retrying,
      ...rest
    } = entry;
    const retrying = fix === "ci" ? retryingOf(entry, info) : undefined;
    entries = entries.map((candidate) =>
      candidate.id === entry.id
        ? // A task that could not finish its update waits until a pass sees it without conflicts.
          {
            ...rest,
            step: "fixing",
            fix,
            failedHead: entry.testedHead ?? info?.head,
            stepSince: iso(),
            green: fix === "update" ? false : green,
            ...(retrying ? { retrying } : fix === "ci" ? { ejectCounted: info?.head ?? "" } : {}),
          }
        : candidate,
    );
    if (!retrying) {
      const ejects = (laneOf(entry.repository, entry.base)?.ejectsInRow ?? 0) + 1;
      setLane(entry.repository, entry.base, {
        ejectsInRow: ejects,
        ...(ejects >= EJECTS_TO_PAUSE ? { pausedAt: iso() } : {}),
      });
    }
    host.notifyEject(refOf(entry), reason);
    await send(entry, ejectMessage(entry, reason, fix));
  }

  const baseTipOf = async (repository: string, base: string): Promise<string> =>
    (
      await options.gh(["api", `repos/${repository}/branches/${base}`, "--jq", ".commit.sha"])
    ).trim();
  const holdsTip = async (repository: string, tip: string, head: string): Promise<boolean> =>
    (
      await options.gh([
        "api",
        `repos/${repository}/compare/${tip}...${head}`,
        "--jq",
        ".behind_by",
      ])
    ).trim() === "0";

  type Outcome = "stayed" | "moved" | "ejected";

  /** The head makes one step. */
  async function stepHead(id: string, info: PrChecks | undefined): Promise<Outcome> {
    let entry = find(id);
    if (!entry) return "stayed";
    const elapsed = now() - Date.parse(entry.stepSince);
    const ejectAt = (fix: MergeQueueFix, reason: string) =>
      eject(entry!, fix, reason, isReady(info), info).then(() => "ejected" as const);

    let tip: string | undefined;
    let holds: boolean | undefined;
    if (info?.head) {
      try {
        tip = await baseTipOf(entry.repository, entry.base);
        holds = await holdsTip(entry.repository, tip, info.head);
      } catch {
        tip = undefined;
        holds = undefined;
      }
      // The task may have left, been archived or lost its approval while `gh` ran.
      const live = stillQueued(id, entry.step);
      if (!live) return "stayed";
      entry = live;
    }
    const head = info?.head;
    const noFix = {
      fix: undefined,
      failedHead: undefined,
      ejectCounted: undefined,
      retrying: undefined,
    };
    const toChecks = () =>
      patch(id, {
        ...noFix,
        step: "checks",
        stepSince: iso(),
        testedHead: head,
        testedBase: tip,
        rerunHead: undefined,
        rerunJobs: undefined,
      });
    const toUpdating = async (prefix = "") => {
      patch(id, {
        ...noFix,
        step: "updating",
        stepSince: iso(),
        testedHead: undefined,
        testedBase: undefined,
        rerunHead: undefined,
        rerunJobs: undefined,
      });
      await send(entry!, `${prefix}${updateMessage(entry)}`);
    };

    switch (entry.step) {
      case "waiting":
      case "fixing": {
        if (holds === undefined || !head) return "stayed";
        if (holds) toChecks();
        else await toUpdating();
        return "moved";
      }
      case "updating": {
        if (holds === true && head) {
          toChecks();
          return "moved";
        }
        if (elapsed >= UPDATE_LIMIT)
          return ejectAt("update", "not up to date with " + entry.base + " within 30 minutes");
        return "stayed";
      }
      case "checks":
      case "merging": {
        const limitReason =
          entry.step === "merging"
            ? elapsed >= MERGE_LIMIT
              ? ["merge", "not merged within 30 minutes of the go-ahead"]
              : undefined
            : undefined;
        if (holds === undefined || !info || !head || tip === undefined) {
          if (limitReason) return ejectAt(limitReason[0] as MergeQueueFix, limitReason[1]!);
          if (entry.step === "checks" && elapsed >= CHECKS_LIMIT)
            return ejectAt("ci", timedOut(info));
          return "stayed";
        }
        if (!holds) {
          await toUpdating("The base branch moved. Do not merge.\n\n");
          return "moved";
        }
        if (head !== entry.testedHead) {
          toChecks();
          return "moved";
        }
        if (entry.step === "merging") {
          return limitReason ? ejectAt("merge", limitReason[1]!) : "stayed";
        }
        const short = head.slice(0, 7);
        if (info.outcome.result === "failed") {
          const failed = info.outcome.failed;
          const names = failed.map((check) => check.name).join(", ");
          const stale =
            entry.rerunHead === head &&
            failed.every((check) => check.url && entry.rerunJobs?.includes(check.url));
          if (stale) {
            // GitHub still lists the jobs the re-run replaced: they count as pending.
            if (elapsed < CHECKS_LIMIT) return "stayed";
            return ejectAt(
              "ci",
              timedOut(
                info,
                failed.map((check) => check.name),
              ),
            );
          }
          if (entry.rerunHead !== head && failed.every((check) => check.runId)) {
            const runs = [...new Set(failed.map((check) => check.runId!))];
            try {
              for (const run of runs)
                await options.gh(["run", "rerun", run, "--failed", "--repo", entry.repository]);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              console.error("[merge-queue] could not re-run failed checks", error);
              if (!stillQueued(id, "checks")) return "stayed";
              return ejectAt(
                "ci",
                `CI failed on ${short}: ${names} (re-run refused: ${message.split("\n")[0]})`,
              );
            }
            if (!stillQueued(id, "checks")) return "stayed";
            patch(id, {
              rerunHead: head,
              rerunJobs: failed.flatMap((check) => (check.url ? [check.url] : [])),
              stepSince: iso(),
            });
            return "moved";
          }
          return ejectAt(
            "ci",
            entry.rerunHead === head
              ? `CI failed on ${short} after one re-run: ${names}`
              : `CI failed on ${short}: ${names} (no run to re-run)`,
          );
        } else if (info.outcome.result === "pending") {
          return elapsed >= CHECKS_LIMIT ? ejectAt("ci", timedOut(info)) : "stayed";
        }
        patch(id, { step: "merging", stepSince: iso(), testedBase: tip });
        await send(entry, mergeMessage(entry, head, tip));
        return "moved";
      }
    }
  }

  /** Its branch got a new commit since the failure, and no required check of that commit failed. */
  const hasPushedFix = (entry: MergeQueueEntryRecord, info: PrChecks | undefined): boolean =>
    entry.step === "fixing" &&
    !leaving.has(entry.id) &&
    entry.failedHead !== undefined &&
    info?.head !== undefined &&
    info.head !== entry.failedHead &&
    info.state === "OPEN" &&
    !info.isDraft &&
    info.outcome.failed.length === 0 &&
    (entry.fix !== "update" || info.mergeable === "MERGEABLE");

  /**
   * The first task whose branch does not hold its base's tip. Its checks do not pass, and only the
   * update can show whether they pass with the base as it is now.
   */
  async function firstBehind(
    waiting: readonly MergeQueueEntryRecord[],
    infos: ReadonlyMap<string, PrChecks>,
  ): Promise<MergeQueueEntryRecord | undefined> {
    const first = waiting[0];
    if (!first) return undefined;
    try {
      const tip = await baseTipOf(first.repository, first.base);
      for (const entry of waiting) {
        const head = infos.get(entry.id)?.head;
        if (head && !(await holdsTip(entry.repository, tip, head)))
          return stillQueued(entry.id, "waiting");
      }
    } catch {
      // The next pass asks again.
    }
    return undefined;
  }

  async function runLane(laneId: string, infos: ReadonlyMap<string, PrChecks>): Promise<void> {
    const inLane = () =>
      entries.filter((entry) => mergeLaneId(entry.repository, entry.base) === laneId);
    // A fixing task that is green again rejoins at the back, with no message.
    for (const entry of inLane()) {
      if (entry.step !== "fixing" || entry.green !== true) continue;
      const {
        fix: _fix,
        failedHead: _failed,
        testedHead: _head,
        testedBase: _base,
        rerunHead: _rerun,
        rerunJobs: _jobs,
        ejectCounted: _counted,
        retrying: _retrying,
        ...rest
      } = entry;
      entries = [
        ...entries.filter((candidate) => candidate.id !== entry.id),
        { ...rest, step: "waiting", stepSince: iso(), green: true },
      ];
    }
    await sendStuckToFixing(inLane(), infos);
    for (let guard = 0; guard < 100; guard++) {
      const members = inLane();
      const first = members[0];
      if (!first) return;
      const lane = laneOf(first.repository, first.base);
      if (lane?.pausedAt !== undefined) return;
      const active = members.find((entry) =>
        ["updating", "checks", "merging"].includes(entry.step),
      );
      // A head that is being left still holds its lane: no step for it and no other head.
      if (active && leaving.has(active.id)) return;
      const waiting = members.filter((entry) => entry.step === "waiting" && !leaving.has(entry.id));
      const head =
        active ??
        waiting.find((entry) => entry.green !== false) ??
        members.find((entry) => hasPushedFix(entry, infos.get(entry.id))) ??
        (await firstBehind(waiting, infos));
      if (!head) return;
      const outcome = await stepHead(head.id, infos.get(head.id));
      // A waiting task that could not be stepped is picked again in the next pass.
      if (outcome !== "ejected") return;
    }
  }

  async function runPass(): Promise<void> {
    if (offReason !== undefined) return;
    const infos = new Map<string, PrChecks>();
    for (const seen of [...entries]) {
      let entry = find(seen.id);
      if (!entry || leaving.has(entry.id)) continue;
      let info: PrChecks | undefined;
      try {
        info = readPr(await options.gh(checksArgs(entry.repository, entry.pr)));
      } catch {
        info = undefined;
      }
      entry = find(seen.id);
      if (!entry || leaving.has(entry.id)) continue;
      // A merge counts even when the task already went on to Done.
      if (info?.state === "MERGED") {
        if (["updating", "checks", "merging"].includes(entry.step)) {
          setLane(entry.repository, entry.base, { ejectsInRow: 0 });
          forgetCounted(entry.repository, entry.base);
        }
        merged = [
          {
            id: entry.id,
            workspaceId: entry.workspaceId,
            sessionId: entry.sessionId,
            // The thread may be gone by now; the record still needs a title to load again.
            ...shownTitle(host.threadTitle(refOf(entry)) || `PR #${entry.pr}`),
            repository: entry.repository,
            base: entry.base,
            pr: entry.pr,
            url: entry.url,
            joinedAt: entry.joinedAt,
            mergedAt: iso(),
          },
          ...merged,
        ].slice(0, MERGED_HISTORY_MAX);
        drop(entry.id);
        continue;
      }
      if (info?.state === "CLOSED") {
        drop(entry.id);
        continue;
      }
      const ref = refOf(entry);
      const task = host.taskOf(entry.path);
      if (
        host.isArchived(ref) ||
        host.isArchiving(ref) ||
        task.stage !== "monitor" ||
        task.approvedPr !== entry.pr
      ) {
        drop(entry.id);
        continue;
      }
      if (info?.base && info.base !== entry.base) {
        // A retargeted pull request goes to the back of its new base's lane, to be updated and tested there.
        const {
          fix: _fix,
          failedHead: _failed,
          testedHead: _head,
          testedBase: _base,
          rerunHead: _rerun,
          rerunJobs: _jobs,
          pendingHead: _pending,
          pendingSince: _since,
          ejectCounted: _counted,
          retrying: _retrying,
          ...rest
        } = entry;
        entries = [
          ...entries.filter((candidate) => candidate.id !== entry!.id),
          { ...rest, base: info.base, step: "waiting", stepSince: iso(), green: isReady(info) },
        ];
        if (!laneOf(entry.repository, info.base)) setLane(entry.repository, info.base, {});
        continue;
      }
      if (info) {
        infos.set(entry.id, info);
        patch(entry.id, {
          checks: {
            total: info.outcome.total,
            done: info.outcome.done,
            failed: info.outcome.failed.map((check) => check.name),
          },
        });
        if (entry.step === "waiting" || entry.step === "fixing")
          patch(entry.id, {
            green: isReady(info) && (entry.fix !== "update" || info.mergeable === "MERGEABLE"),
          });
        trackPending(entry, info);
        if (entry.step === "fixing" && entry.fix === "ci") applyRetries(entry, info);
      }
    }
    const laneIds = new Set<string>();
    for (const entry of entries) laneIds.add(mergeLaneId(entry.repository, entry.base));
    for (const laneId of laneIds) await runLane(laneId, infos);
    await commit();
  }

  /** Runs `work` after the work before it: passes, joins and resumes never overlap. */
  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = chain.then(work);
    chain = next.then(
      () => undefined,
      (error: unknown) => console.error("[merge-queue] queued work failed", error),
    );
    return next;
  }

  function tick(): Promise<void> {
    return serialize(runPass);
  }

  async function resumeNow(laneId: string): Promise<LeaveResult> {
    const lane = lanes.find(
      (candidate) => mergeLaneId(candidate.repository, candidate.base) === laneId,
    );
    if (!lane || lane.pausedAt === undefined)
      return { ok: false, reason: "This lane is not paused." };
    const { pausedAt: _paused, ...rest } = lane;
    lanes = lanes.map((candidate) =>
      candidate === lane ? { ...rest, ejectsInRow: 0 } : candidate,
    );
    const before = entries;
    forgetCounted(lane.repository, lane.base);
    if (!(await commit())) {
      entries = before;
      // `commit` already dropped the unpaused lane, which has no tasks.
      lanes = [
        ...lanes.filter(
          (candidate) =>
            !(candidate.repository === lane.repository && candidate.base === lane.base),
        ),
        lane,
      ];
      host.publish(views(), merged);
      return {
        ok: false,
        reason: "The merge queue could not save merge-queue.json; the lane stays paused.",
      };
    }
    return { ok: true };
  }

  async function joinNow(
    ref: SessionRef,
    input: { readonly pr: number; readonly url: string; readonly base: string },
  ): Promise<void> {
    const reject = async (reason: string) => {
      await sendCommand(ref, `/lifecycle-merge-queue-left off ${reason}`);
    };
    if (offReason !== undefined) return reject(offReason);
    const parsed = parsePullRequestUrl(input.url);
    const path = host.workspacePath(ref.workspaceId);
    if (!parsed || parsed.number !== input.pr || !input.base || !path)
      return reject(
        `The merge queue could not read pull request ${input.url || "#" + input.pr} (repository, base branch or worktree unknown).`,
      );
    const known = entries.find(
      (entry) =>
        entry.workspaceId === ref.workspaceId &&
        entry.sessionId === ref.sessionId &&
        entry.pr === input.pr,
    );
    if (known) return;
    entries = [
      ...entries.filter(
        (entry) => !(entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId),
      ),
      {
        id: randomUUID(),
        ...ref,
        path,
        repository: parsed.repository,
        base: input.base,
        pr: input.pr,
        url: input.url,
        joinedAt: iso(),
        step: "waiting",
        stepSince: iso(),
      },
    ];
    const hadLane = laneOf(parsed.repository, input.base) !== undefined;
    if (!hadLane)
      lanes = [...lanes, { repository: parsed.repository, base: input.base, ejectsInRow: 0 }];
    const joined = entries.at(-1)!;
    if (!(await commit())) {
      // No approval may outlive a join that was not saved.
      drop(joined.id);
      if (!hadLane)
        lanes = lanes.filter(
          (lane) => !(lane.repository === parsed.repository && lane.base === input.base),
        );
      host.publish(views(), merged);
      await reject("The merge queue could not save merge-queue.json in the app's data folder.");
    }
  }

  return {
    views,
    /** Loads the saved queue. A file that does not decode turns the queue off. */
    async initialize(): Promise<void> {
      try {
        const file = await host.load();
        const loaded = iso();
        // Time while the app was closed does not count toward a limit.
        entries = file.entries.map((entry) => ({
          ...entry,
          ...(["updating", "checks", "merging"].includes(entry.step) ? { stepSince: loaded } : {}),
          ...(entry.pendingSince ? { pendingSince: loaded } : {}),
        }));
        lanes = file.lanes;
        merged = file.merged ?? [];
        offReason = undefined;
      } catch (error) {
        console.error("[merge-queue] merge-queue.json is invalid; the merge queue is off", error);
        entries = [];
        lanes = [];
        offReason = "The merge queue is off: merge-queue.json in the app's data folder is invalid.";
      }
      host.publish(views(), merged);
    },
    isOff: () => offReason !== undefined,
    /** The task joins the back of its lane; one that is in the queue keeps its place. The caller runs a pass. */
    join(
      ref: SessionRef,
      input: { readonly pr: number; readonly url: string; readonly base: string },
    ): Promise<void> {
      return serialize(() => joinNow(ref, input));
    },
    /** The user removes a task, waiting, at the head or fixing. Its lead clears the approval first. */
    async leave(ref: SessionRef): Promise<LeaveResult> {
      const entry = entries.find(
        (candidate) =>
          candidate.workspaceId === ref.workspaceId && candidate.sessionId === ref.sessionId,
      );
      if (!entry) return { ok: false, reason: "This task is not in the merge queue." };
      leaving.add(entry.id);
      try {
        await host.runCommand(ref, "/lifecycle-merge-queue-left removed");
      } catch (error) {
        leaving.delete(entry.id);
        host.publish(views(), merged);
        const message = error instanceof Error ? error.message : String(error);
        return {
          ok: false,
          reason: `Could not tell the lead to stop: ${message}. The task stays in the merge queue; try Leave queue again.`,
        };
      }
      leaving.delete(entry.id);
      drop(entry.id);
      await commit();
      return { ok: true };
    },
    /** The user resumes a paused lane. */
    resume(laneId: string): Promise<LeaveResult> {
      return serialize(() => resumeNow(laneId));
    },
    /** One pass over every lane; passes never overlap. */
    tick,
    laneLabel: mergeLaneLabel,
  };
}

export type MergeQueueOwner = ReturnType<typeof createMergeQueueOwner>;
