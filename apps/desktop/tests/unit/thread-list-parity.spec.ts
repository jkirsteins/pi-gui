// The stored digests are the results of the TypeScript rules before they moved into the core,
// recorded again only when a rule itself changed (card routing: every choice and confirmation
// goes to the entry point's agent). A digest that differs with no rule change is a bug: do not
// record it again to make it pass.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  archiveOrderUnder,
  descendantThreads,
  workflowTreeOf,
} from "../../contracts/archive-family";
import type { DesktopAppState, SessionRecord } from "../../contracts/desktop-state";
import { resolveDecisions, resolvedValues } from "../../contracts/lead-decisions";
import { isFinishedStage, splitStageTitle } from "../../contracts/stage-title";
import {
  readOnlyEntryOf,
  taskLeadOf,
  taskThreadsOf,
  topThreadOf,
  workflowLeadOf,
} from "../../contracts/task-threads";
import { recencyBucketId } from "../../contracts/thread-recency";
import {
  buildThreadSidebarModel,
  ciSource,
  comparePinnedThreads,
  flattenThreadTrees,
  folderActivity,
  listedThreadKeys,
  quietMark,
  rolledUpWorkers,
  runningSource,
  sessionThreadKey,
  sidebarRowKey,
  threadHistoryPreview,
  threadIndicator,
  visibleThreadShortcutOrder,
  type SidebarListRow,
  type ThreadListEntry,
  type ThreadSidebarModel,
} from "../../contracts/thread-groups";
import {
  cardRoute,
  decidesPlanChanges,
  leadCardsForUser,
  notificationTarget,
  openQuestionIds,
  shownCards,
  threadCards,
  workflowDecisionValues,
  type ThreadCard,
} from "../../contracts/workflow-cards";
import {
  checkMilestones,
  compareWorkflowNodes,
  directBlockers,
  isQueued,
  milestoneName,
  nextMilestones,
  planShape,
  relatedTasks,
  sharedBlockers,
  stepIds,
  workflowSteps,
} from "../../contracts/workflow-order";
import {
  workflowCounts,
  workflowNodeKind,
  workflowProgressText,
} from "../../contracts/workflow-progress";
import { blockingDependencies } from "../../contracts/workflows";
import { generateState, NOW_MS, seeded, type GeneratedState } from "../helpers/thread-list-states";

const STATES = 200;
const DIGESTS = resolve(__dirname, "..", "fixtures", "thread-list-digests.json");

/** How often each rule answered with something, over all states. */
const reached = new Map<string, number>();
function hit(name: string, present: boolean = true): void {
  if (present) reached.set(name, (reached.get(name) ?? 0) + 1);
}

function sessionsByKey(state: DesktopAppState): Map<string, SessionRecord> {
  return new Map(
    state.workspaces.flatMap((workspace) =>
      workspace.sessions.map((session) => [`${workspace.id}:${session.id}`, session] as const),
    ),
  );
}

function results({ state }: GeneratedState, seed: number) {
  const random = seeded(seed + 1);
  const sessions = sessionsByKey(state);
  const model = buildThreadSidebarModel(state, NOW_MS);

  const dialogs = new Set(
    Object.values(state.sessionExtensionUiBySession).flatMap((ui) => ui.pendingDialogs),
  );
  const entry = (row: ThreadListEntry): unknown => {
    const { session, quickAnswer, children, ...rest } = row;
    return {
      ...rest,
      session: session.id,
      sameSession: sessions.get(sessionThreadKey(row)) === session,
      ...(quickAnswer
        ? { quickAnswer: quickAnswer.requestId, sameDialog: dialogs.has(quickAnswer) }
        : {}),
      ...(children ? { children: children.map(entry) } : {}),
    };
  };
  const listRow = (row: SidebarListRow): unknown =>
    row.kind === "thread"
      ? { thread: sessionThreadKey(row.entry) }
      : row.kind === "run"
        ? { run: row.run.id, folderId: row.folderId, same: state.scriptRuns.includes(row.run) }
        : {
            start: row.start.id,
            folderId: row.folderId,
            same: state.threadStarts.includes(row.start),
          };
  const modelResult = (built: ThreadSidebarModel) => ({
    folders: built.folders.map((folder) => folder.id),
    groups: built.workspaceGroups.map((group) => ({
      workspace: group.workspace.id,
      same: state.workspaces.includes(group.workspace),
      threads: group.threads.map(sessionThreadKey),
      rows: group.rows.map((row) => [sidebarRowKey(row), listRow(row)]),
    })),
    pinned: built.pinnedThreads.map(sessionThreadKey),
    sections: built.recencySections.map((section) => ({
      bucket: section.bucket,
      label: section.label,
      threads: section.threads.map(sessionThreadKey),
      rows: section.rows.map(listRow),
    })),
    archived: built.archivedThreads.map(sessionThreadKey),
    archivedRuns: built.archivedRuns.map(listRow),
    recency: built.recencyOrder.map(entry),
  });

  // An unchanged state keeps every row object; a changed title replaces that row and its parents.
  const again = buildThreadSidebarModel(state, NOW_MS, model);
  const rowsOf = (built: ThreadSidebarModel) =>
    new Map(
      [...built.recencyOrder, ...built.archivedThreads].map(
        (row) => [sessionThreadKey(row), row] as const,
      ),
    );
  const firstRows = rowsOf(model);
  const stable = [...rowsOf(again)].every(([key, row]) => firstRows.get(key) === row);
  const changedKey = [...firstRows.keys()][random.int(Math.max(1, firstRows.size))];
  const changedState: DesktopAppState = {
    ...state,
    workspaces: state.workspaces.map((workspace) => ({
      ...workspace,
      sessions: workspace.sessions.map((session) =>
        `${workspace.id}:${session.id}` === changedKey
          ? { ...session, title: `${session.title} changed` }
          : session,
      ),
    })),
  };
  const changed = buildThreadSidebarModel(changedState, NOW_MS, model);
  const replaced = [...rowsOf(changed)]
    .filter(([key, row]) => firstRows.get(key) !== row)
    .map(([key]) => key);

  const allRows = flattenThreadTrees([...model.recencyOrder, ...model.archivedThreads]);
  const marks = allRows.map((row) => {
    const result = [
      sessionThreadKey(row),
      threadIndicator(row),
      quietMark(row) ?? null,
      ciSource(row) ?? null,
      runningSource(row) ?? null,
      rolledUpWorkers(row) ?? null,
    ] as const;
    hit(`mark:${result[1]}`);
    hit("quietMark", result[2] !== null);
    hit("quietMark:rolled-up", quietMark(row)?.source === "rolled-up");
    hit("quietMark:wakeAt", quietMark(row)?.wakeAt !== undefined);
    hit("rolledUpWorkers", result[5] !== null);
    hit("rolledUpWorkers:taskIds", /TASK-|task-/.test(result[5] ?? ""));
    hit("rolledUpWorkers:helpers", /helper/.test(result[5] ?? ""));
    hit("rolledUpWorkers:roles", /Designer|Implementer|Reviewer|Babysitter/.test(result[5] ?? ""));
    hit("quickAnswer", row.quickAnswer !== undefined);
    hit("mergeStatus", row.mergeStatus !== undefined);
    hit("workflowProgress", row.workflowProgress !== undefined);
    hit("nestedRows", row.children !== undefined);
    return result;
  });
  const activity = [
    ...model.workspaceGroups.map((group) => folderActivity(group.threads)),
    folderActivity(model.pinnedThreads),
    folderActivity(model.recencyOrder),
  ];

  const allKeys = [...firstRows.keys()];
  const expandedThreadKeys = new Set(allKeys.filter(() => random.chance(0.5)));
  const expandedHistory = new Set([
    ...model.folders.filter(() => random.chance(0.5)).map((folder) => `workspace:${folder.id}`),
    ...["today", "older"].filter(() => random.chance(0.5)).map((bucket) => `bucket:${bucket}`),
  ]);
  const collapsedWorkspaceIds = model.folders
    .filter(() => random.chance(0.3))
    .map((folder) => folder.id);
  const shortcuts = (["workspace", "time"] as const).map((grouping) =>
    visibleThreadShortcutOrder({
      grouping,
      model,
      expandedHistory,
      archivedOpen: random.chance(0.5),
      collapsedWorkspaceIds,
      expandedThreadKeys,
    }).map(sessionThreadKey),
  );
  const lists = {
    flat: allRows.map(sessionThreadKey),
    flatExpanded: flattenThreadTrees(
      model.pinnedThreads.concat(model.recencyOrder),
      expandedThreadKeys,
    ).map(sessionThreadKey),
    shortcuts,
    preview: model.workspaceGroups.map((group) => [
      threadHistoryPreview(group.rows, false).visible.length,
      threadHistoryPreview(group.rows, false).overflow,
      threadHistoryPreview(group.rows, true).visible.length,
    ]),
    listed: [...listedThreadKeys(model)],
    pinnedSorted: [...model.recencyOrder]
      .sort((a, b) => comparePinnedThreads(a, b, state.pinnedSessionOrder))
      .map(sessionThreadKey),
  };

  const refs = [
    ...[...sessions.keys()].map((key) => {
      const [workspaceId, sessionId] = key.split(":") as [string, string];
      return { workspaceId, sessionId };
    }),
    { workspaceId: "p0", sessionId: "missing" },
    { workspaceId: "nope", sessionId: "s0" },
  ];
  const card = (item: ThreadCard) => ({
    owner: item.owner,
    dialog: item.dialog.requestId,
    sameDialog: dialogs.has(item.dialog),
    subtask: item.subtask ?? null,
    from: item.from ?? null,
  });
  const lookups = refs.map((ref) => {
    const lead = workflowLeadOf(state.workflows, ref);
    const taskLead = taskLeadOf(state, ref);
    const readOnly = readOnlyEntryOf(state, ref);
    const threads = taskThreadsOf(state, ref);
    const descendants = descendantThreads(state.childThreadLinks, ref);
    const tree = workflowTreeOf(state, ref);
    const order = archiveOrderUnder(state, ref);
    const cards = threadCards(state, ref);
    const pending =
      state.sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`]?.pendingDialogs ??
      [];
    const leadCards = leadCardsForUser(state, ref);
    const routes = pending.map((dialog) => {
      const route = cardRoute(state, ref, dialog);
      const target = notificationTarget(state, ref, dialog);
      hit("cardRoute", route !== undefined);
      hit("cardRoute:toAgent", route?.toAgent === true);
      hit("cardRoute:subtask", route?.subtask !== undefined);
      hit("cardRoute:from", route?.from !== undefined);
      hit("notificationTarget:none", target === undefined);
      return [dialog.requestId, route ?? null, target ?? null];
    });
    const decides = decidesPlanChanges(state, ref);
    hit("lead", lead !== undefined);
    hit("readOnly:lead", readOnly?.kind === "lead");
    hit("readOnly:workflow", readOnly?.kind === "workflow");
    hit("taskThreads", (threads?.length ?? 0) > 1);
    hit("workflowTree", tree.length > 0);
    hit("archiveOrder", order.length > 1);
    hit("cards", cards.length > 0);
    hit(
      "cards:forwarded",
      cards.some((item) => item.from !== undefined || item.subtask !== undefined),
    );
    hit("leadCards:filtered", leadCards.length < pending.length);
    hit("decidesPlanChanges", decides);
    const rootWorkspaceId = ref.workspaceId;
    return {
      ref,
      lead: lead ? [lead.workflow.id, lead.node.taskId] : null,
      top: topThreadOf(state.childThreadLinks, ref),
      taskLead: taskLead ?? null,
      readOnly: readOnly ?? null,
      threads: threads ?? null,
      descendants,
      tree,
      order,
      cards: cards.map(card),
      shown: shownCards(state, ref).map(card),
      open: [...openQuestionIds(state, ref)],
      leadCards: leadCards.map((dialog) => dialog.requestId),
      routes,
      decides,
      decisions: resolveDecisions(state.leadDecisions, {
        rootWorkspaceId,
        sessionKey: `${ref.workspaceId}:${ref.sessionId}`,
      }).map((row) => [row.type, row.value, row.pinned]),
      values: resolvedValues(state.leadDecisions, { rootWorkspaceId }),
    };
  });

  const ui = state.sessionExtensionUiBySession;
  const workflows = state.workflows.map((workflow) => {
    const nodes = workflow.nodes;
    const steps = workflowSteps(nodes);
    const names = steps.map((_, index) => ` name ${index}\t x `);
    // A plan change: drop the first node and, sometimes, every dependency of the last one.
    const after = nodes
      .slice(1)
      .map((node, index) =>
        index === nodes.length - 2 && random.chance(0.5) ? { ...node, waitsOn: [] } : node,
      );
    const counts = workflowCounts(workflow, ui, state.leadDecisions);
    const perNode = nodes.map((node) => {
      const kind = workflowNodeKind(node, workflow, ui, state.leadDecisions);
      const blockers = directBlockers(node, nodes);
      const related = relatedTasks(node.taskId, nodes);
      hit(`node:${kind}`);
      hit("directBlockers", blockers.length > 0);
      hit("related", related.upstream.size > 0 && related.downstream.size > 0);
      return {
        id: node.taskId,
        kind,
        blocking: blockingDependencies(node, nodes),
        blockers,
        queued: isQueued(node, nodes),
        upstream: [...related.upstream].sort(),
        downstream: [...related.downstream].sort(),
      };
    });
    const shared = steps.map((step) => sharedBlockers(step, nodes));
    hit(
      "sharedBlockers",
      shared.some((ids) => ids.length > 0),
    );
    hit("multiStep", steps.length > 1);
    return {
      values: workflowDecisionValues(state, workflow),
      sorted: [...nodes].sort(compareWorkflowNodes).map((node) => node.taskId),
      steps: stepIds(nodes),
      perNode,
      shared,
      milestones: [0, 1, 2, 3, 4].map((index) => milestoneName(workflow.milestones, index)),
      shape: planShape(nodes, workflow.milestones),
      checked: [
        checkMilestones(nodes, names),
        checkMilestones(nodes, undefined),
        checkMilestones(nodes, [...names, "extra"]),
        checkMilestones(
          nodes,
          names.map(() => "  "),
        ),
      ],
      next: [
        nextMilestones(nodes, after, workflow.milestones, undefined),
        nextMilestones(nodes, nodes, ["a"], undefined),
        nextMilestones(nodes, after, undefined, names.slice(1)),
      ],
      // The recorded digests predate the skipped count, and no generated state skips.
      counts: { ...counts, skipped: undefined },
      progress: workflowProgressText(counts),
    };
  });

  const stages = [...sessions.values()].map((session) => {
    const stage = splitStageTitle(session.title).stage;
    return [isFinishedStage(stage), recencyBucketId(session.updatedAt, NOW_MS)];
  });

  return {
    stable,
    result: {
      model: modelResult(model),
      changed: replaced,
      marks,
      activity,
      lists,
      lookups,
      workflows,
      stages,
    },
  };
}

function digest(generated: GeneratedState, seed: number) {
  const { stable, result } = results(generated, seed);
  const text = JSON.stringify(result, (_key, value: unknown) =>
    typeof value === "string" ? (generated.times.get(value) ?? value) : value,
  );
  return { stable, digest: createHash("sha256").update(text).digest("hex") };
}

test("the core gives the results that the TypeScript rules gave", () => {
  const digests = Array.from({ length: STATES }, (_, seed) => {
    const built = digest(generateState(seed), seed);
    expect(built.stable, `state ${seed} keeps its row objects`).toBe(true);
    return built.digest;
  });
  if (process.env.RECORD_THREAD_LIST_DIGESTS) {
    writeFileSync(DIGESTS, `${JSON.stringify(digests, null, 2)}\n`);
  }
  const stored = JSON.parse(readFileSync(DIGESTS, "utf8")) as string[];
  expect(stored).toHaveLength(STATES);
  expect(
    digests.flatMap((value, seed) => (value === stored[seed] ? [] : [seed])),
    "states whose result differs",
  ).toEqual([]);

  if (process.env.PRINT_THREAD_LIST_COVERAGE) {
    console.log(JSON.stringify(Object.fromEntries([...reached].sort()), null, 1));
  }

  // Without these the digests would not exercise the rules.
  for (const name of [
    "quietMark",
    "quietMark:rolled-up",
    "quietMark:wakeAt",
    "rolledUpWorkers",
    "rolledUpWorkers:taskIds",
    "rolledUpWorkers:helpers",
    "rolledUpWorkers:roles",
    "quickAnswer",
    "mergeStatus",
    "workflowProgress",
    "nestedRows",
    "mark:waiting",
    "mark:pausing",
    "mark:user-paused",
    "mark:running",
    "mark:slot",
    "mark:paused",
    "mark:ready",
    "mark:ci",
    "mark:sleeping",
    "mark:failed",
    "mark:unseen",
    "mark:none",
    "cardRoute",
    "cardRoute:toAgent",
    "cardRoute:subtask",
    "cardRoute:from",
    "notificationTarget:none",
    "lead",
    "readOnly:lead",
    "readOnly:workflow",
    "taskThreads",
    "workflowTree",
    "archiveOrder",
    "cards",
    "cards:forwarded",
    "leadCards:filtered",
    "decidesPlanChanges",
    "node:done",
    "node:failed",
    "node:needs-you",
    "node:running",
    "node:queued",
    "node:waiting",
    "directBlockers",
    "related",
    "sharedBlockers",
    "multiStep",
  ]) {
    expect(reached.get(name) ?? 0, name).toBeGreaterThanOrEqual(20);
  }
});
