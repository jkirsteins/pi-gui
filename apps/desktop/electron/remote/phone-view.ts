import { homedir } from "node:os";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type {
  Message,
  ThreadSummary,
  TranscriptEntry,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState, SessionExtensionUiUpdate } from "../../contracts/desktop-state";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import type { IntentOfThread } from "../../contracts/thread-intent";
import { PushScheduler, type PushSchedulerOptions } from "../windows/push-scheduler";
import { openQuestionIds } from "./phone-questions";
import {
  imageAnswer,
  LARGE_IMAGES_SINCE_VERSION,
  projectIconMessage,
  type ImageAnswer,
} from "./phone-images";
import { PhoneImageCopies } from "./phone-image-copy";
import { handlePhoneCommand, type PhoneCommandHost } from "./phone-commands";
import {
  handlePhoneProjectCommand,
  handlePhoneScriptsRequest,
  type PhoneProjectHost,
} from "./phone-projects";
import { PhoneBacklog, type PhoneBacklogHost } from "./phone-backlog";
import {
  handlePhoneResumeMergeLane,
  projectMergeQueue,
  type PhoneMergeHost,
} from "./phone-merge-queue";
import { projectDecisionsMessage, threadDecisionsMessage } from "./phone-decisions";
import { PhoneRunWatch, type PhoneRunHost } from "./phone-run-watch";
import {
  handlePhoneStart,
  newThreadOptionsMessage,
  threadModelOptionsMessage,
  type PhoneStartHost,
  handlePhoneCreateProject,
  newProjectOptionsMessage,
  type PhoneCreateHost,
} from "./phone-start";
import { PhoneUploads, type ImageSize } from "./phone-uploads";
import {
  changeMessage,
  findSessionByKey,
  pageMessage,
  projectCards,
  projectMcpWaits,
  projectAttachments,
  projectLimits,
  projectQuestionSections,
  projectThreads,
  projectQueue,
  DECISIONS_SINCE_VERSION,
  MCP_WAITS_SINCE_VERSION,
  projectTranscript,
  sectionMessage,
  projectIntent,
  projectWorkflow,
  snapshotMessages,
  threadStartTranscript,
  type PhoneChange,
  type PhoneProjection,
} from "./phone-projection";

export type { PhoneChange, PhoneProjection };

export interface PhoneViewHost {
  snapshot(): DesktopAppState;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  subscribeToExtensionUi(listener: (update: SessionExtensionUiUpdate) => void): () => void;
  getThreadTranscript(sessionRef: SessionRef): Promise<readonly TranscriptMessage[] | undefined>;
  threadIntent(sessionRef: SessionRef): Promise<IntentOfThread>;
  send(message: Message): void;
  readonly uploads: {
    readonly root: string;
    readonly measure: (bytes: Buffer) => ImageSize | undefined;
  };
  readonly commands: Omit<PhoneCommandHost, "takeAttachments" | "dropAttachments">;
  readonly start: Omit<PhoneStartHost, "takeAttachments" | "dropAttachments">;
  readonly create: PhoneCreateHost;
  readonly mergeQueue: PhoneMergeHost;
  /** The protocol version of the phone's session; the newest when it is not known. */
  readonly phoneVersion?: number;
  readonly projects: PhoneProjectHost;
  readonly runs: PhoneRunHost;
  readonly backlog: PhoneBacklogHost;
  readProjectIcon(
    workspaceId: string,
  ): Promise<{ readonly bytes: Buffer; readonly contentType: string } | undefined>;
}

const sameJson = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

export const RESEND_SNAPSHOT: unique symbol = Symbol("resend snapshot");
export type PhoneDiff = PhoneChange | typeof RESEND_SNAPSHOT;

export function diffProjection(
  previous: PhoneProjection,
  next: PhoneProjection,
): PhoneDiff | undefined {
  // A transcript the phone does not hold (the thread came back, or its read failed before) is
  // sent whole: a snapshot replaces every entry.
  if (next.transcript !== undefined && previous.transcript?.thread !== next.transcript.thread) {
    return RESEND_SNAPSHOT;
  }
  // A change cannot clear a field, so a board that went away (it stopped fitting, or the
  // transcript read failed) goes out as a snapshot without one.
  if (previous.workflow && !next.workflow) return RESEND_SNAPSHOT;
  const change: {
    -readonly [K in keyof PhoneChange]: PhoneChange[K];
  } = {};
  if (!sameJson(previous.projects, next.projects)) {
    change.projects = [...next.projects];
  }
  const before = new Map(previous.threads.map((thread) => [thread.id, thread]));
  const changed = next.threads.filter((thread) => {
    const old = before.get(thread.id);
    return !old || !sameJson(old, thread);
  });
  if (changed.length > 0) {
    change.threads = changed;
  }
  if (!sameJson(previous.cards, next.cards)) {
    change.cards = [...next.cards];
  }
  if (!sameJson(previous.mcpWaits ?? [], next.mcpWaits ?? [])) {
    change.mcp_waits = [...(next.mcpWaits ?? [])];
  }
  if (!sameJson(previous.queue, next.queue)) {
    change.queue = [...next.queue];
  }
  if (!sameJson(previous.mergeQueue ?? [], next.mergeQueue ?? [])) {
    change.merge_queue = [...(next.mergeQueue ?? [])];
  }
  if (!sameJson(previous.limits, next.limits)) {
    change.limits = [...next.limits];
  }
  if (next.intent && !sameJson(previous.intent, next.intent)) {
    change.intent = next.intent;
  }
  if (next.workflow && !sameJson(previous.workflow, next.workflow)) {
    change.workflow = next.workflow;
  }
  const nextIds = next.threads.map((thread) => thread.id);
  const nextSet = new Set(nextIds);
  const removed = previous.threads.map((thread) => thread.id).filter((id) => !nextSet.has(id));
  if (removed.length > 0) {
    change.removed_threads = removed;
  }
  const expected = [
    ...previous.threads.map((thread) => thread.id).filter((id) => nextSet.has(id)),
    ...nextIds.filter((id) => !before.has(id)),
  ];
  if (!sameJson(expected, nextIds)) {
    change.thread_order = nextIds;
  }
  const old = previous.transcript;
  const current = next.transcript;
  if (old && current && old.thread === current.thread) {
    const shared = Math.min(old.entries.length, current.entries.length);
    let start = 0;
    while (start < shared && sameJson(old.entries[start], current.entries[start])) {
      start += 1;
    }
    if (start < shared || old.entries.length !== current.entries.length) {
      change.transcript = {
        thread: current.thread,
        start,
        entries: current.entries.slice(start) as TranscriptEntry[],
      };
    }
  }
  return Object.keys(change).length > 0 ? change : undefined;
}

type Clock = Pick<
  PushSchedulerOptions<PhoneProjection, PhoneChange>,
  "now" | "setTimer" | "clearTimer"
> & {
  /** Epoch milliseconds, for the times in the limit lines. */
  readonly wallNow?: () => number;
};

const LIMIT_REFRESH_MS = 60_000;

const PAGE_BURST = 32;
const PAGES_PER_SECOND = 30;

/**
 * The image answers of one phone. The answers of one image go in the order asked; reading and
 * sending is one at a time, paced so that the relay's budget keeps room for everything else.
 */
class PhoneImageQueue {
  private readonly preparing = new Map<string, Promise<void>>();
  private readonly answers: ImageAnswer[] = [];
  private tokens = PAGE_BURST;
  private filled: number;
  private sending = false;
  private timer: unknown;
  private disposed = false;

  constructor(
    private readonly send: (message: Message) => void,
    private readonly clock: {
      readonly now: () => number;
      readonly setTimer: (callback: () => void, ms: number) => unknown;
      readonly clearTimer: (handle: unknown) => void;
    },
  ) {
    this.filled = clock.now();
  }

  /** `prepare` runs outside the queue, so a slow copy holds up no other image. */
  add(image: string, prepare: () => Promise<ImageAnswer | undefined>): void {
    const next: Promise<void> = (this.preparing.get(image) ?? Promise.resolve())
      .then(prepare)
      .then((answer) => {
        if (answer) this.answers.push(answer);
        this.kick();
      })
      .catch((error: unknown) => console.error("[phone] image failed", error))
      .finally(() => {
        if (this.preparing.get(image) === next) this.preparing.delete(image);
      });
    this.preparing.set(image, next);
  }

  dispose(): void {
    this.disposed = true;
    this.answers.length = 0;
    if (this.timer !== undefined) this.clock.clearTimer(this.timer);
  }

  private kick(): void {
    this.drain().catch((error: unknown) => console.error("[phone] image failed", error));
  }

  private async drain(): Promise<void> {
    if (this.sending || this.timer !== undefined || this.disposed) return;
    this.sending = true;
    try {
      while (this.answers.length > 0 && !this.disposed) {
        const now = this.clock.now();
        this.tokens = Math.min(
          PAGE_BURST,
          this.tokens + ((now - this.filled) * PAGES_PER_SECOND) / 1000,
        );
        this.filled = now;
        if (this.tokens < 1) {
          this.timer = this.clock.setTimer(
            () => {
              this.timer = undefined;
              this.kick();
            },
            Math.ceil(((1 - this.tokens) * 1000) / PAGES_PER_SECOND),
          );
          return;
        }
        this.tokens -= 1;
        const answer = this.answers.shift();
        if (!answer) break;
        try {
          this.send(await answer());
        } catch (error) {
          console.error("[phone] image failed", error);
        }
      }
    } finally {
      this.sending = false;
    }
  }
}

/** One phone's view of main's state: a snapshot for every subscribe, then numbered changes. */
export class PhoneView {
  private readonly scheduler: PushScheduler<PhoneProjection, PhoneDiff>;
  private readonly unsubscribers: (() => void)[];
  private subscribed = false;
  private openKey: string | undefined;
  private lastProjection: PhoneProjection | undefined;
  private refreshId = 0;
  private readonly uploads: PhoneUploads;
  private readonly runWatch: PhoneRunWatch;
  private readonly backlog: PhoneBacklog;
  private readonly imageCopies = new PhoneImageCopies();
  private readonly images: PhoneImageQueue;
  private disposed = false;
  private limitTimer: unknown;
  private readonly wallNow: () => number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(
    private readonly host: PhoneViewHost,
    clock: Clock = {},
  ) {
    this.wallNow = clock.wallNow ?? Date.now;
    this.setTimer = clock.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer = clock.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
    this.scheduler = new PushScheduler<PhoneProjection, PhoneDiff>({
      ...clock,
      diff: diffProjection,
      send: (push) => {
        const messages =
          push.kind === "full" || push.delta === RESEND_SNAPSHOT
            ? snapshotMessages(push.seq, push.state)
            : changeMessage(push.seq, push.baseSeq, push.delta, push.state);
        for (const message of messages) host.send(message);
      },
    });
    this.uploads = new PhoneUploads({
      root: host.uploads.root,
      snapshot: () => host.snapshot(),
      measure: host.uploads.measure,
      send: (message) => {
        if (!this.disposed) host.send(message);
      },
    });
    this.images = new PhoneImageQueue(
      (message) => {
        if (!this.disposed) host.send(message);
      },
      {
        now: clock.now ?? (() => performance.now()),
        setTimer: this.setTimer,
        clearTimer: this.clearTimer,
      },
    );
    this.runWatch = new PhoneRunWatch(host.runs, (message) => host.send(message), {
      now: clock.now ?? (() => performance.now()),
      setTimer: this.setTimer,
      clearTimer: this.clearTimer,
    });
    this.backlog = new PhoneBacklog(host.backlog, (message) => {
      if (!this.disposed) host.send(message);
    });
    this.unsubscribers = [
      host.subscribe(() => this.refresh()),
      host.subscribeToExtensionUi(() => this.refresh()),
    ];
  }

  /** The thread the phone has open, for the test hooks. */
  openThread(): string | undefined {
    return this.openKey;
  }

  receive(message: Message): void {
    switch (message.type) {
      case "subscribe": {
        const thread = (message.content as { thread?: unknown } | undefined)?.thread;
        const state = this.host.snapshot();
        this.openKey =
          typeof thread === "string" &&
          (findSessionByKey(state, thread) ||
            state.threadStarts.some((start) => start.id === thread))
            ? thread
            : undefined;
        this.subscribed = true;
        this.lastProjection = undefined;
        this.scheduler.reset();
        this.refresh();
        return;
      }
      case "page_request": {
        const { thread, before } = message.content;
        const page = pageMessage(this.lastProjection, thread, before);
        if (page) this.host.send(page);
        return;
      }
      case "section_request": {
        const { thread, question, section, offset } = message.content;
        const page = sectionMessage(this.lastProjection, thread, question, section, offset);
        if (page) this.host.send(page);
        return;
      }
      case "image_request": {
        const { thread, image, offset, attempt, large } = message.content;
        const projection = this.lastProjection;
        const prepare: () => Promise<ImageAnswer | undefined> =
          image.type === "project_icon"
            ? async () => {
                const answer = await projectIconMessage(
                  this.host.snapshot(),
                  thread,
                  image.content,
                  offset,
                  attempt,
                  this.host.readProjectIcon,
                );
                return async () => answer;
              }
            : () =>
                imageAnswer(projection, thread, image, offset, attempt, {
                  version: this.host.phoneVersion ?? LARGE_IMAGES_SINCE_VERSION,
                  large: large === true,
                  copies: this.imageCopies,
                });
        this.images.add(JSON.stringify([thread, image]), prepare);
        return;
      }
      case "upload_start":
        this.uploads.start(message.content);
        return;
      case "upload_chunk":
        this.uploads.chunk(message.content);
        return;
      case "command": {
        const result = handlePhoneCommand(message.content, {
          ...this.host.commands,
          takeAttachments: (command, thread, ids) => this.uploads.take(command, thread, ids),
          dropAttachments: (command) => this.uploads.drop(command),
        });
        if (result instanceof Promise) {
          result
            .then((answer) => {
              if (!this.disposed) this.host.send(answer);
            })
            .catch((error: unknown) => console.error("[phone] command result failed", error));
        } else if (result) {
          this.host.send(result);
        }
        return;
      }
      case "new_thread_options_request": {
        const answer = newThreadOptionsMessage(message.content, this.host.snapshot());
        if (answer) this.host.send(answer);
        return;
      }
      case "thread_model_options_request": {
        const answer = threadModelOptionsMessage(message.content, this.host.snapshot());
        if (answer) this.host.send(answer);
        return;
      }
      case "new_project_options_request":
        this.host.send(newProjectOptionsMessage(this.host.snapshot(), homedir()));
        return;
      case "create_project":
        this.answer(handlePhoneCreateProject(message.content, this.host.create));
        return;
      case "start_thread": {
        const result = handlePhoneStart(message.content, {
          ...this.host.start,
          takeAttachments: (command, project, ids) =>
            this.uploads.takeForStart(command, project, ids),
          dropAttachments: (command) => this.uploads.drop(command),
        });
        if (result instanceof Promise) {
          result
            .then((answer) => {
              if (!this.disposed) this.host.send(answer);
            })
            .catch((error: unknown) => console.error("[phone] start result failed", error));
        } else if (result) {
          this.host.send(result);
        }
        return;
      }
      case "resume_merge_lane":
        this.answer(handlePhoneResumeMergeLane(message.content, this.host.mergeQueue));
        return;
      case "project_command":
        this.answer(handlePhoneProjectCommand(message.content, this.host.projects));
        return;
      case "watch_run": {
        const run = (message.content as { run?: unknown } | undefined)?.run;
        this.runWatch.watch(typeof run === "string" ? run : undefined);
        return;
      }
      case "backlog_projects_request":
        this.backlog
          .projects()
          .catch((error: unknown) => console.error("[phone] backlog failed", error));
        return;
      case "backlog_watch":
        this.backlog.watch(message.content);
        return;
      case "backlog_task_request":
        this.backlog
          .task(message.content)
          .catch((error: unknown) => console.error("[phone] backlog failed", error));
        return;
      case "thread_decisions_request": {
        const answer = threadDecisionsMessage(this.host.snapshot(), message.content);
        if (answer) this.host.send(answer);
        return;
      }
      case "project_decisions_request": {
        const answer = projectDecisionsMessage(this.host.snapshot(), message.content);
        if (answer) this.host.send(answer);
        return;
      }
      case "scripts_request":
        this.answer(handlePhoneScriptsRequest(message.content, this.host.projects));
        return;
      default:
        return;
    }
  }

  private answer(result: Message | Promise<Message> | undefined): void {
    if (result instanceof Promise) {
      result
        .then((answer) => {
          if (!this.disposed) this.host.send(answer);
        })
        .catch((error: unknown) => console.error("[phone] project answer failed", error));
    } else if (result) {
      this.host.send(result);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopLimitTimer();
    this.runWatch.dispose();
    this.backlog.dispose();
    this.images.dispose();
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.scheduler.dispose();
    this.uploads
      .dispose()
      .catch((error: unknown) => console.error("[phone] uploads dispose failed", error));
  }

  private push(projection: PhoneProjection): void {
    this.lastProjection = projection;
    this.scheduler.update(projection);
  }

  private stopLimitTimer(): void {
    if (this.limitTimer === undefined) return;
    this.clearTimer(this.limitTimer);
    this.limitTimer = undefined;
  }

  /** Relative times in the limit lines go stale, so a shown limit projects again every minute. */
  private keepLimitsCurrent(shown: boolean): void {
    if (!shown) {
      this.stopLimitTimer();
      return;
    }
    if (this.limitTimer !== undefined) return;
    this.limitTimer = this.setTimer(() => {
      this.limitTimer = undefined;
      this.refresh();
    }, LIMIT_REFRESH_MS);
  }

  private refresh(): void {
    if (!this.subscribed || this.disposed) return;
    const id = ++this.refreshId;
    const state = this.host.snapshot();
    const list = { ...projectThreads(state), mergeQueue: projectMergeQueue(state) };
    const limits = projectLimits(state, this.wallNow());
    this.keepLimitsCurrent(limits.length > 0);
    const thread = this.openKey;
    const listed: ThreadSummary | undefined = list.threads.find((entry) => entry.id === thread);
    const start =
      thread && listed ? state.threadStarts.find((entry) => entry.id === thread) : undefined;
    const found = thread && listed && !start ? findSessionByKey(state, thread) : undefined;
    if (thread && start) {
      this.push({
        ...list,
        cards: [],
        queue: [],
        limits,
        transcript: {
          thread,
          entries: projectTranscript(
            threadStartTranscript(start),
            start.status === "running" ? "running" : "failed",
          ),
          questions: new Map(),
          attachments: new Map(),
        },
      });
      return;
    }
    if (!thread || !found) {
      this.push({ ...list, cards: [], queue: [], limits });
      return;
    }
    const open = found.ref;
    const session = found.session;
    const cards = projectCards(state, open);
    const mcpWaits =
      (this.host.phoneVersion ?? MCP_WAITS_SINCE_VERSION) >= MCP_WAITS_SINCE_VERSION
        ? projectMcpWaits(state, open)
        : [];
    // Read after the waits, so the queue and the transcript are of the same moment.
    const queue = () => projectQueue(this.host.commands.queuedMessages(open));
    const openIds = openQuestionIds(state, open);
    const workflow = projectWorkflow(state, open, new Set(list.threads.map((entry) => entry.id)));
    const version = this.host.phoneVersion ?? DECISIONS_SINCE_VERSION;
    const intent = this.host.threadIntent(open).then(
      (value) => projectIntent(value),
      (error: unknown) => {
        console.error("[phone] intent failed", error);
        return undefined;
      },
    );
    Promise.all([this.host.getThreadTranscript(open), intent])
      .then(([transcript, projectedIntent]) => {
        if (id !== this.refreshId || this.disposed) return;
        this.push({
          ...list,
          cards,
          mcpWaits,
          queue: queue(),
          limits,
          ...(projectedIntent ? { intent: projectedIntent } : {}),
          ...(workflow ? { workflow } : {}),
          transcript: {
            thread,
            entries: projectTranscript(transcript ?? [], session.status, openIds, version),
            questions: projectQuestionSections(transcript ?? [], openIds, version),
            attachments: projectAttachments(transcript ?? [], openIds, version),
          },
        });
      })
      .catch((error: unknown) => {
        console.error("[phone] transcript failed", error);
        // No board without its thread's transcript: the phone takes a snapshot's board only
        // together with the transcript of the thread it has open.
        if (id === this.refreshId && !this.disposed)
          this.push({ ...list, cards, mcpWaits, queue: queue(), limits });
      });
  }
}
