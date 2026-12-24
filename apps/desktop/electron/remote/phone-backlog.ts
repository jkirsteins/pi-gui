import type {
  BacklogComment as PhoneComment,
  BacklogList,
  BacklogProblem,
  BacklogProject,
  BacklogTask,
  BacklogTaskDetail as PhoneTaskDetail,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { BacklogProblemKind } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  BACKLOG_TASK_ID,
  type BacklogErrorKind,
  type BacklogRepository,
  type BacklogResult,
  type BacklogTaskDetail,
  type BacklogTaskList,
  type BacklogTaskSummary,
} from "../../contracts/backlog";
import { sortTasks } from "../../contracts/backlog-view-model";
import {
  MAX_PLAINTEXT_BYTES,
  TITLE_MAX_CHARS,
  TRIMMED_SUFFIX,
  messageBytes,
} from "./phone-projection";
import { cutChars } from "./phone-questions";

export interface PhoneBacklogHost {
  listRepositories(): Promise<readonly BacklogRepository[]>;
  getTasks(repositoryId: string): Promise<BacklogResult<BacklogTaskList>>;
  getTask(repositoryId: string, taskId: string): Promise<BacklogResult<BacklogTaskDetail>>;
  /** Watches one repository's backlog for the phone, replacing the earlier watch; null stops it. */
  watch(repositoryId: string | null, onChanged: () => void): void;
}

export const NO_BACKLOG = "This project has no backlog.";
export const LIST_TASK_TOO_LARGE = "A task is too large to show on the phone.";
export const STATUSES_TOO_LONG = "The backlog's statuses are too long to show on the phone.";
export const TASK_TOO_LARGE = "The task is too large to show on the phone.";

const KINDS: Record<BacklogErrorKind, BacklogProblemKind> = {
  "cli-missing": BacklogProblemKind.CliMissing,
  "cli-error": BacklogProblemKind.CliError,
  schema: BacklogProblemKind.Schema,
  "not-found": BacklogProblemKind.NotFound,
};

const SHORT_TEXT_BYTES = 64;
const ID_MAX_BYTES = 256;
const STATUSES_MAX_BYTES = 8192;
const PROBLEM_MAX_BYTES = 8192;

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

function logFailure(error: unknown): void {
  console.error("[phone] backlog failed", error);
}

function problem(kind: BacklogProblemKind, message: string): BacklogProblem {
  let text = message;
  while (jsonBytes(text) > PROBLEM_MAX_BYTES) text = halve(text);
  return { kind, message: text };
}

function problemPage(project: string, revision: number, found: BacklogProblem): Message {
  return listMessage({ project, revision, start: 0, total: 0, problem: found });
}

function thrown(error: unknown): BacklogProblem {
  return problem(
    BacklogProblemKind.CliError,
    error instanceof Error ? error.message : String(error),
  );
}

function seconds(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const ms = Date.parse(text);
  if (Number.isNaN(ms)) return undefined;
  const value = Math.floor(ms / 1000);
  return value >= 0 && value <= 0xffffffff ? value : undefined;
}

export function phoneBacklogTasks(tasks: readonly BacklogTaskSummary[]): BacklogTask[] {
  const ranks = new Map<BacklogTaskSummary, number>();
  for (const [index, task] of sortTasks(tasks, "manual").entries()) ranks.set(task, index);
  return tasks.map((task) => {
    const phone: BacklogTask = {
      id: task.id,
      title: task.title,
      status: task.status,
      rank: ranks.get(task) ?? 0,
    };
    if (task.priority !== undefined) phone.priority = task.priority;
    if (task.type !== undefined) phone.task_type = task.type;
    if (task.labels.length > 0) phone.labels = [...task.labels];
    if (task.milestone !== undefined) phone.milestone = task.milestone;
    if (task.dependencies.length > 0) phone.dependencies = [...task.dependencies];
    if (task.parentTaskId !== undefined) phone.parent = task.parentTaskId;
    if (task.isReady) phone.ready = true;
    const created = seconds(task.createdAt);
    if (created !== undefined) phone.created = created;
    const updated = seconds(task.updatedAt ?? task.createdAt);
    if (updated !== undefined) phone.updated = updated;
    return phone;
  });
}

function listMessage(page: BacklogList): Message {
  return { type: "backlog_list", content: page };
}

function fitTask(task: BacklogTask, budget: number): BacklogTask | undefined {
  const copy: BacklogTask = {
    ...task,
    labels: task.labels ? [...task.labels] : undefined,
    dependencies: task.dependencies ? [...task.dependencies] : undefined,
  };
  if (copy.labels === undefined) delete copy.labels;
  if (copy.dependencies === undefined) delete copy.dependencies;
  while (jsonBytes(copy) > budget) {
    const texts: { bytes: number; cut: () => void }[] = [];
    for (const field of [
      "title",
      "status",
      "priority",
      "task_type",
      "milestone",
      "parent",
    ] as const) {
      const text = copy[field];
      if (text !== undefined) {
        texts.push({ bytes: utf8Bytes(text), cut: () => (copy[field] = halve(text)) });
      }
    }
    for (const list of [copy.labels, copy.dependencies]) {
      for (const [index, text] of (list ?? []).entries()) {
        texts.push({ bytes: utf8Bytes(text), cut: () => (list![index] = halve(text)) });
      }
    }
    const longest = texts.reduce<(typeof texts)[number] | undefined>(
      (best, entry) => (best === undefined || entry.bytes > best.bytes ? entry : best),
      undefined,
    );
    if (longest === undefined || longest.bytes <= SHORT_TEXT_BYTES) return undefined;
    longest.cut();
  }
  return copy;
}

export function backlogListMessages(
  project: string,
  revision: number,
  list: BacklogTaskList,
): Message[] {
  const statuses = [...list.statuses];
  const total = list.tasks.length;
  if (jsonBytes(statuses) > STATUSES_MAX_BYTES) {
    return [
      problemPage(project, revision, problem(BacklogProblemKind.CliError, STATUSES_TOO_LONG)),
    ];
  }
  if (total === 0) {
    return [listMessage({ project, revision, start: 0, total: 0, statuses })];
  }
  const header = messageBytes(
    listMessage({ project, revision, start: total, total, statuses, tasks: [] }),
  );
  const tasks: BacklogTask[] = [];
  for (const task of phoneBacklogTasks(list.tasks)) {
    const cut = fitTask(task, MAX_PLAINTEXT_BYTES - header);
    if (cut === undefined) {
      return [
        problemPage(project, revision, problem(BacklogProblemKind.CliError, LIST_TASK_TOO_LARGE)),
      ];
    }
    tasks.push(cut);
  }
  const pages: Message[] = [];
  let start = 0;
  while (start < total) {
    let bytes = messageBytes(listMessage({ project, revision, start, total, statuses, tasks: [] }));
    let end = start;
    while (end < total) {
      const add = jsonBytes(tasks[end]) + (end > start ? 1 : 0);
      if (bytes + add > MAX_PLAINTEXT_BYTES) break;
      bytes += add;
      end += 1;
    }
    pages.push(
      listMessage({ project, revision, start, total, statuses, tasks: tasks.slice(start, end) }),
    );
    start = end;
  }
  return pages;
}

function utf8Bytes(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function halve(text: string): string {
  const body = text.endsWith(TRIMMED_SUFFIX) ? text.slice(0, -TRIMMED_SUFFIX.length) : text;
  const bytes = Buffer.from(body, "utf8");
  let end = Math.floor(bytes.length / 2);
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end -= 1;
  return bytes.subarray(0, end).toString("utf8") + TRIMMED_SUFFIX;
}

export function backlogDetailMessage(
  project: string,
  task: string,
  detail: BacklogTaskDetail,
): Message {
  const content: PhoneTaskDetail = { project, task };
  if (detail.createdAt !== undefined) content.created = detail.createdAt;
  if (detail.updatedAt !== undefined) content.updated = detail.updatedAt;
  if (detail.description !== undefined) content.description = detail.description;
  if (detail.acceptanceCriteria.length > 0) {
    content.criteria = detail.acceptanceCriteria.map((criterion) =>
      criterion.checked ? { text: criterion.text, checked: true } : { text: criterion.text },
    );
  }
  if (detail.implementationPlan !== undefined) content.plan = detail.implementationPlan;
  if (detail.implementationNotes !== undefined) content.notes = detail.implementationNotes;
  if (detail.finalSummary !== undefined) content.summary = detail.finalSummary;
  if (detail.comments.length > 0) {
    content.comments = detail.comments.map((comment) => {
      const phone: PhoneComment = { body: comment.body };
      if (comment.author !== undefined) phone.author = comment.author;
      if (comment.createdAt !== undefined) phone.created = comment.createdAt;
      return phone;
    });
  }
  if (detail.references.length > 0) content.references = [...detail.references];
  const message: Message = { type: "backlog_task_detail", content };
  while (messageBytes(message) > MAX_PLAINTEXT_BYTES) {
    const texts: { bytes: number; cut: () => void }[] = [];
    for (const field of ["description", "plan", "notes", "summary"] as const) {
      const text = content[field];
      if (text !== undefined) {
        texts.push({ bytes: utf8Bytes(text), cut: () => (content[field] = halve(text)) });
      }
    }
    for (const comment of content.comments ?? []) {
      texts.push({
        bytes: utf8Bytes(comment.body),
        cut: () => (comment.body = halve(comment.body)),
      });
    }
    const longest = texts.reduce<(typeof texts)[number] | undefined>(
      (best, entry) => (best === undefined || entry.bytes > best.bytes ? entry : best),
      undefined,
    );
    if (longest === undefined || longest.bytes <= SHORT_TEXT_BYTES) {
      return {
        type: "backlog_task_detail",
        content: {
          project,
          task,
          problem: problem(BacklogProblemKind.CliError, TASK_TOO_LARGE),
        },
      };
    }
    longest.cut();
  }
  return message;
}

function resultProblem(result: { kind: BacklogErrorKind; message: string }): BacklogProblem {
  return problem(KINDS[result.kind], result.message);
}

export class PhoneBacklog {
  private project: string | undefined;
  private watching = false;
  private revision = 0;
  private reading = false;
  private again = false;
  private token = 0;
  private taskToken = 0;
  private disposed = false;

  constructor(
    private readonly host: PhoneBacklogHost,
    private readonly send: (message: Message) => void,
  ) {}

  async projects(): Promise<void> {
    const repositories = await this.host.listRepositories();
    const projects: BacklogProject[] = [];
    for (const repository of repositories.filter((entry) => entry.hasBacklog)) {
      projects.push({ id: repository.id, name: cutChars(repository.name, TITLE_MAX_CHARS) });
      if (messageBytes({ type: "backlog_projects", content: { projects } }) > MAX_PLAINTEXT_BYTES) {
        projects.pop();
        break;
      }
    }
    this.send({ type: "backlog_projects", content: { projects } });
  }

  watch(raw: unknown): void {
    const project = (raw as { project?: unknown } | undefined)?.project;
    if (project === undefined || project === null) {
      this.stop();
      return;
    }
    if (typeof project !== "string" || project === "" || jsonBytes(project) > ID_MAX_BYTES) return;
    this.start(project).catch(logFailure);
  }

  private stop(): void {
    this.token += 1;
    this.project = undefined;
    if (this.watching) {
      this.watching = false;
      this.host.watch(null, () => undefined);
    }
  }

  private sendProblem(project: string, found: BacklogProblem): void {
    this.revision += 1;
    this.send(problemPage(project, this.revision, found));
  }

  private async start(project: string): Promise<void> {
    const token = ++this.token;
    this.project = project;
    let repositories: readonly BacklogRepository[];
    try {
      repositories = await this.host.listRepositories();
    } catch (error) {
      if (token === this.token && !this.disposed) this.sendProblem(project, thrown(error));
      return;
    }
    if (token !== this.token || this.disposed) return;
    if (!repositories.some((repository) => repository.id === project && repository.hasBacklog)) {
      if (this.watching) {
        this.watching = false;
        this.host.watch(null, () => undefined);
      }
      this.project = undefined;
      this.sendProblem(project, problem(BacklogProblemKind.NotFound, NO_BACKLOG));
      return;
    }
    this.watching = true;
    this.host.watch(project, () => {
      this.read().catch(logFailure);
    });
    await this.read();
  }

  private async read(): Promise<void> {
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    try {
      do {
        this.again = false;
        await this.readOnce();
      } while (this.again && !this.disposed);
    } finally {
      this.reading = false;
    }
  }

  private async readOnce(): Promise<void> {
    const project = this.project;
    if (project === undefined) return;
    let result: BacklogResult<BacklogTaskList>;
    let failed: BacklogProblem | undefined;
    try {
      result = await this.host.getTasks(project);
    } catch (error) {
      failed = thrown(error);
      result = { ok: false, kind: "cli-error", message: "" };
    }
    if (this.disposed || this.project !== project) return;
    if (failed) {
      this.sendProblem(project, failed);
    } else if (!result.ok) {
      this.sendProblem(project, resultProblem(result));
    } else {
      this.revision += 1;
      for (const page of backlogListMessages(project, this.revision, result.value)) {
        this.send(page);
      }
    }
  }

  async task(raw: unknown): Promise<void> {
    const content = raw as { project?: unknown; task?: unknown } | undefined;
    const project = content?.project;
    const task = content?.task;
    if (typeof project !== "string" || project === "" || jsonBytes(project) > ID_MAX_BYTES) return;
    if (typeof task !== "string" || !BACKLOG_TASK_ID.test(task) || jsonBytes(task) > ID_MAX_BYTES) {
      return;
    }
    const token = ++this.taskToken;
    const answer = (found: BacklogProblem): Message => ({
      type: "backlog_task_detail",
      content: { project, task, problem: found },
    });
    let message: Message;
    try {
      const repositories = await this.host.listRepositories();
      if (!repositories.some((repository) => repository.id === project && repository.hasBacklog)) {
        message = answer(problem(BacklogProblemKind.NotFound, NO_BACKLOG));
      } else {
        const result = await this.host.getTask(project, task);
        message = result.ok
          ? backlogDetailMessage(project, task, result.value)
          : answer(resultProblem(result));
      }
    } catch (error) {
      message = answer(thrown(error));
    }
    if (!this.disposed && token === this.taskToken) this.send(message);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
  }
}
