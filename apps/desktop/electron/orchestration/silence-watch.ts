import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { taskLeadOf, taskThreadsOf, workflowLeadOf } from "../../contracts/task-threads";

/** Silence this long sends a message; this long again sends the next one. */
const SILENCE_MS = 45 * 60_000;
/** A longer gap between two checks is a start of the app or a sleep of the Mac. */
const GAP_MS = 5 * 60_000;
/** Nothing is judged this long after a gap, so that threads that go on by themselves can write. */
const SETTLE_MS = 10 * 60_000;
const MESSAGES = 2;

/** One piece of watched work: a workflow subtask's group, or one worker or helper. */
export interface WatchedWork {
  /** "subtask:<workflow id>:<task id>" or "thread:<session key>". */
  readonly key: string;
  /** "TASK-2 (title)", or the thread's pill label. */
  readonly label: string;
  /** The row that gets the mark. */
  readonly lead: SessionRef;
  /** The workflow thread, or the lead. */
  readonly recipient: SessionRef;
  readonly threads: readonly { readonly ref: SessionRef; readonly label: string }[];
  readonly waiting: boolean;
}

export interface SilenceRecord {
  readonly key: string;
  readonly lead: SessionRef;
  /** ISO time before which silence does not count: first seen, or the end of a wait. */
  readonly from: string;
  readonly waiting?: true;
  readonly sent: 0 | 1 | 2;
  /** ISO time of the check that sent last. */
  readonly sentAt?: string;
  readonly stalled?: true;
}

export interface SilenceFacts {
  readonly state: Pick<
    DesktopAppState,
    | "workspaces"
    | "childThreadLinks"
    | "orchestrationChildren"
    | "workflows"
    | "mcpWaitsBySession"
    | "mergeQueue"
  >;
  hasOpenCard(ref: SessionRef): boolean;
  isPaused(ref: SessionRef): boolean;
}

export interface SilenceWatchHost {
  now(): number;
  facts(): SilenceFacts;
  lastOwnWrite(ref: SessionRef): Promise<number | undefined>;
  read(): Promise<readonly SilenceRecord[]>;
  save(records: readonly SilenceRecord[]): Promise<void>;
  deliver(ref: SessionRef, text: string): Promise<unknown>;
  notifyStalled(work: WatchedWork, silentMs: number): void;
  changed(): void;
}

export function watchedWork(facts: SilenceFacts): readonly WatchedWork[] {
  const { state } = facts;
  const live = new Map<string, { ref: SessionRef; running: boolean }>();
  for (const workspace of state.workspaces)
    for (const session of workspace.sessions) {
      if (session.archivedAt) continue;
      const ref = { workspaceId: workspace.id, sessionId: session.id };
      live.set(sessionKey(ref), { ref, running: session.status === "running" });
    }
  const owed = new Set(
    state.orchestrationChildren
      .filter((child) => child.noticeDue)
      .map((child) =>
        sessionKey({ workspaceId: child.childWorkspaceId, sessionId: child.childSessionId }),
      ),
  );
  const queued = new Set(
    state.mergeQueue.flatMap((lane) =>
      lane.entries.filter((entry) => entry.step !== "fixing").map((entry) => sessionKey(entry)),
    ),
  );
  const piece = (work: Omit<WatchedWork, "waiting">): WatchedWork => ({
    ...work,
    waiting:
      queued.has(sessionKey(work.lead)) ||
      work.threads.some(
        ({ ref }) =>
          facts.hasOpenCard(ref) ||
          facts.isPaused(ref) ||
          (state.mcpWaitsBySession[sessionKey(ref)]?.length ?? 0) > 0,
      ),
  });
  const refOf = ({ workspaceId, sessionId }: SessionRef): SessionRef => ({
    workspaceId,
    sessionId,
  });

  const found: WatchedWork[] = [];
  for (const workflow of state.workflows) {
    if (!live.has(sessionKey(workflow))) continue;
    for (const node of workflow.nodes) {
      const lead = node.lead;
      if (node.status !== "running" || !lead || !live.has(sessionKey(lead))) continue;
      const threads = taskThreadsOf(state, lead)?.map((thread) => ({
        ref: refOf(thread),
        label: thread.label,
      })) ?? [{ ref: lead, label: "Lead" }];
      found.push(
        piece({
          key: `subtask:${workflow.id}:${node.taskId}`,
          label: `${node.taskId} (${node.title})`,
          lead,
          recipient: refOf(workflow),
          threads,
        }),
      );
    }
  }
  for (const [key, { ref }] of live) {
    const lead = taskLeadOf(state, ref);
    if (!lead || sessionKey(lead) !== key || workflowLeadOf(state.workflows, ref)) continue;
    for (const thread of taskThreadsOf(state, ref) ?? []) {
      const worker = refOf(thread);
      const workerKey = sessionKey(worker);
      if (thread.role === "lead" || !(live.get(workerKey)?.running || owed.has(workerKey)))
        continue;
      found.push(
        piece({
          key: `thread:${workerKey}`,
          label: thread.label,
          lead: ref,
          recipient: ref,
          threads: [{ ref: worker, label: thread.label }],
        }),
      );
    }
  }
  return found;
}

export function silenceMessage(
  work: WatchedWork,
  lastWrites: readonly (number | undefined)[],
  now: number,
  sent: number,
): string {
  const lines = work.threads.map(({ ref, label }, index) => {
    const last = lastWrites[index];
    const wrote =
      last === undefined
        ? "has not written yet"
        : `last wrote ${Math.floor((now - last) / 60_000)} minutes ago, at ${new Date(last).toISOString()}`;
    return `- ${label} (thread ${ref.sessionId}): ${wrote}`;
  });
  return [
    `[Silence check] ${work.label} has written nothing for ${(sent * SILENCE_MS) / 60_000} minutes.`,
    "",
    ...lines,
    "",
    "This may be a false alarm. Check the threads and their last step yourself with read_thread before you act. If the work is moving, for example a long command or test run, do nothing. If it has stopped, get it going again.",
    ...(sent === MESSAGES
      ? [
          `This is the second and last message about this silence. In ${SILENCE_MS / 60_000} minutes pi-gui tells the user.`,
        ]
      : []),
  ].join("\n");
}

export function createSilenceWatch(host: SilenceWatchHost) {
  const records = new Map<string, SilenceRecord>();
  let lastCheck: number | undefined;
  let activeFrom = 0;
  let checking = false;
  // Kept between checks, so that a failed save is repeated.
  let unsaved = false;

  const stalledLeads = (): ReadonlySet<string> =>
    new Set(
      [...records.values()]
        .filter((record) => record.stalled)
        .map((record) => sessionKey(record.lead)),
    );

  const run = async (now: number): Promise<void> => {
    const work = watchedWork(host.facts());
    const watched = new Set(work.map((entry) => entry.key));
    const put = (record: SilenceRecord) => {
      records.set(record.key, record);
      unsaved = true;
    };
    const save = async () => {
      try {
        await host.save([...records.values()]);
        unsaved = false;
      } catch (error) {
        console.error("[silence-watch] watch not saved", error);
      }
    };
    for (const key of records.keys()) {
      if (watched.has(key)) continue;
      records.delete(key);
      unsaved = true;
    }
    const nowIso = new Date(now).toISOString();
    for (const piece of work) {
      const { key, lead } = piece;
      const fresh = (from: string) => ({ key, lead, from, sent: 0 as const });
      let record = records.get(key);
      if (!record) put((record = fresh(nowIso)));
      if (piece.waiting) {
        if (!record.waiting) put({ ...fresh(nowIso), waiting: true });
        continue;
      }
      if (record.waiting) put((record = fresh(nowIso)));

      const lastWrites = await Promise.all(
        piece.threads.map(({ ref }) =>
          host.lastOwnWrite(ref).catch((error) => {
            console.error("[silence-watch] last write not read", ref.sessionId, error);
            return undefined;
          }),
        ),
      );
      const last = Math.max(0, ...lastWrites.map((time) => time ?? 0));
      if (record.sentAt && last > Date.parse(record.sentAt)) {
        put((record = fresh(new Date(last).toISOString())));
      }
      const silentSince = Math.max(Date.parse(record.from), last);
      const sentAt = record.sentAt ? Date.parse(record.sentAt) : 0;
      if (record.stalled || now < Math.max(silentSince, sentAt) + SILENCE_MS) continue;

      if (record.sent < MESSAGES) {
        const sent = (record.sent + 1) as 1 | 2;
        put({ ...record, sent, sentAt: nowIso });
        await save();
        // Not awaited: a recipient that hangs must not hold up the other work.
        host
          .deliver(piece.recipient, silenceMessage(piece, lastWrites, now, sent))
          .catch((error) => console.error("[silence-watch] message not delivered", error));
      } else {
        put({ ...record, stalled: true });
        await save();
        host.notifyStalled(piece, now - silentSince);
      }
    }
    if (unsaved) await save();
  };

  return {
    async load(): Promise<void> {
      try {
        for (const record of await host.read()) records.set(record.key, record);
      } catch (error) {
        console.error("[silence-watch] saved watch could not be read", error);
      }
    },
    async check(): Promise<void> {
      if (checking) return;
      const now = host.now();
      if (lastCheck === undefined || now - lastCheck > GAP_MS) activeFrom = now;
      lastCheck = now;
      if (now < activeFrom + SETTLE_MS) return;
      checking = true;
      const before = [...stalledLeads()].sort().join();
      try {
        await run(now);
      } finally {
        checking = false;
        if ([...stalledLeads()].sort().join() !== before) host.changed();
      }
    },
    stalledLeads,
  };
}
