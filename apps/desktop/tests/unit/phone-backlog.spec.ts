import { expect, test } from "@playwright/test";
import type {
  BacklogList,
  BacklogTaskDetail as PhoneTaskDetail,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type {
  BacklogResult,
  BacklogRepository,
  BacklogTaskDetail,
  BacklogTaskList,
  BacklogTaskSummary,
} from "../../contracts/backlog";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "../../electron/remote/phone-projection";
import {
  LIST_TASK_TOO_LARGE,
  STATUSES_TOO_LONG,
  backlogListMessages,
  phoneBacklogTasks,
} from "../../electron/remote/phone-backlog";
import { PhoneView } from "../../electron/remote/phone-view";
import { fakeClock, fakeHost, stateOf } from "./phone-fake-host";

function setup() {
  const time = fakeClock();
  const fake = fakeHost(stateOf([]), time.at);
  const view = new PhoneView(fake.host, time.clock);
  const messages = <T extends Message["type"]>(type: T) =>
    fake.sent.map((entry) => entry.message).filter((m) => m.type === type) as Extract<
      Message,
      { type: T }
    >[];
  const receive = (message: unknown) => view.receive(message as Message);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return { fake, view, messages, receive, settle };
}

const repo = (id: string, name: string, hasBacklog: boolean): BacklogRepository => ({
  id,
  name,
  hasBacklog,
});

function summary(n: number, extra: Partial<BacklogTaskSummary> = {}): BacklogTaskSummary {
  return {
    id: `TASK-${n}`,
    title: "t".repeat(200),
    status: "To Do",
    labels: [],
    dependencies: [],
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    isReady: false,
    ordinal: 300 - n,
    createdAt: "2026-12-01T00:00:00Z",
    ...extra,
  };
}

const detail = (extra: Partial<BacklogTaskDetail> = {}): BacklogTaskDetail => ({
  ...summary(1),
  title: "One",
  acceptanceCriteria: [],
  comments: [],
  references: [],
  ...extra,
});

test("the phone gets the projects that have a backlog", async () => {
  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = [
    repo("W1", "pi-gui", true),
    repo("W2", "website", false),
    repo("W3", "n".repeat(200), true),
  ];
  receive({ type: "backlog_projects_request" });
  await settle();
  const sent = messages("backlog_projects");
  expect(sent).toHaveLength(1);
  expect(sent[0]!.content.projects).toEqual([
    { id: "W1", name: "pi-gui" },
    { id: "W3", name: "n".repeat(120) },
  ]);
});

test("a watched backlog reaches the phone in pages and again after each change until the watch stops", async () => {
  const { fake, view, messages, receive, settle } = setup();
  fake.backlog.repositories = [repo("W1", "pi-gui", true)];
  const tasks = Array.from({ length: 300 }, (_, i) => summary(i + 1));
  tasks[0] = summary(1, {
    priority: "high",
    type: "bug",
    labels: ["ios"],
    milestone: "v1",
    dependencies: ["TASK-2"],
    parentTaskId: "TASK-9",
    isReady: true,
    createdAt: "2026-12-09T17:21:04Z",
    updatedAt: "2026-12-10T10:04:52Z",
  });
  fake.backlog.lists.set("W1", {
    ok: true,
    value: { statuses: ["To Do", "Done"], tasks } satisfies BacklogTaskList,
  });
  receive({ type: "backlog_watch", content: { project: "W1" } });
  await settle();
  expect(fake.backlog.watches).toEqual(["W1"]);
  const pages = messages("backlog_list").map((m) => m.content);
  expect(pages.length).toBeGreaterThanOrEqual(2);
  const revision = pages[0]!.revision;
  let count = 0;
  for (const page of pages) {
    expect(page.project).toBe("W1");
    expect(page.revision).toBe(revision);
    expect(page.total).toBe(300);
    expect(page.statuses).toEqual(["To Do", "Done"]);
    expect(page.start).toBe(count);
    count += page.tasks?.length ?? 0;
  }
  for (const entry of fake.sent) {
    if (entry.message.type === "backlog_list") {
      expect(messageBytes(entry.message)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
    }
  }
  const all = pages.flatMap((page) => page.tasks ?? []);
  expect(all.map((task) => task.id)).toEqual(tasks.map((task) => task.id));
  expect(all[0]).toMatchObject({
    id: "TASK-1",
    priority: "high",
    task_type: "bug",
    labels: ["ios"],
    milestone: "v1",
    dependencies: ["TASK-2"],
    parent: "TASK-9",
    ready: true,
    rank: 299,
    created: 1796836864,
    updated: 1796897092,
  });
  expect(all[1]).toEqual({
    id: "TASK-2",
    title: "t".repeat(200),
    status: "To Do",
    rank: 298,
    created: 1796083200,
    updated: 1796083200,
  });

  const before = messages("backlog_list").length;
  fake.backlog.change();
  await settle();
  const later = messages("backlog_list")
    .slice(before)
    .map((m) => m.content);
  expect(later.length).toBeGreaterThanOrEqual(2);
  expect(later[0]!.revision).toBeGreaterThan(revision);

  receive({ type: "backlog_watch", content: {} });
  const afterStop = messages("backlog_list").length;
  fake.backlog.change();
  await settle();
  expect(fake.backlog.watches.at(-1)).toBeNull();
  expect(messages("backlog_list")).toHaveLength(afterStop);

  receive({ type: "backlog_watch", content: { project: "W1" } });
  await settle();
  view.dispose();
  expect(fake.backlog.watches.at(-1)).toBeNull();
});

test("a backlog the desktop cannot read reaches the phone as a problem", async () => {
  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = [
    repo("W2", "website", false),
    repo("W3", "three", true),
    repo("W4", "four", true),
  ];
  fake.backlog.lists.set("W3", {
    ok: false,
    kind: "cli-missing",
    message: "Backlog.md CLI not found.",
  });
  fake.backlog.lists.set("W4", new Error("Unknown backlog repository"));
  for (const project of ["W2", "W3", "W4"]) {
    receive({ type: "backlog_watch", content: { project } });
    await settle();
  }
  const pages = messages("backlog_list").map((m) => m.content as BacklogList);
  expect(pages).toHaveLength(3);
  expect(pages.map((page) => page.project)).toEqual(["W2", "W3", "W4"]);
  for (const [index, page] of pages.entries()) {
    expect(page.start).toBe(0);
    expect(page.total).toBe(0);
    expect(page.tasks ?? []).toEqual([]);
    if (index > 0) expect(page.revision).toBeGreaterThan(pages[index - 1]!.revision);
  }
  expect(pages.map((page) => page.problem)).toEqual([
    { kind: "not_found", message: "This project has no backlog." },
    { kind: "cli_missing", message: "Backlog.md CLI not found." },
    { kind: "cli_error", message: "Unknown backlog repository" },
  ]);
  expect(fake.backlog.watches).not.toContain("W2");
  const count = fake.sent.length;
  receive({ type: "backlog_watch", content: { project: 7 } });
  await settle();
  expect(fake.sent).toHaveLength(count);
});

test("the phone gets a task's text, trimmed to fit one message", async () => {
  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = [repo("W1", "pi-gui", true), repo("W2", "website", false)];
  fake.backlog.details.set("W1:TASK-1", {
    ok: true,
    value: detail({
      createdAt: "2026-12-09T17:21:04Z",
      updatedAt: "2026-12-10T10:04:52Z",
      description: "Do **it**.",
      acceptanceCriteria: [
        { text: "Works", checked: true },
        { text: "Tested", checked: false },
      ],
      implementationPlan: "1. Step",
      implementationNotes: "Noted",
      finalSummary: "Done",
      comments: [{ body: "Looks good", author: "pi", createdAt: "2026-12-10T10:00:00Z" }],
      references: ["src/a.ts"],
    }),
  });
  fake.backlog.details.set("W1:TASK-2", {
    ok: true,
    value: detail({ id: "TASK-2", description: "d".repeat(200000), implementationPlan: "Short" }),
  });
  fake.backlog.details.set("W1:TASK-3", {
    ok: false,
    kind: "not-found",
    message: "Task TASK-3 not found.",
  });
  const ask = async (content: unknown) => {
    receive({ type: "backlog_task_request", content });
    await settle();
  };
  await ask({ project: "W1", task: "TASK-1" });
  const first = messages("backlog_task_detail");
  expect(first).toHaveLength(1);
  expect(first[0]!.content).toEqual({
    project: "W1",
    task: "TASK-1",
    created: "2026-12-09T17:21:04Z",
    updated: "2026-12-10T10:04:52Z",
    description: "Do **it**.",
    criteria: [{ text: "Works", checked: true }, { text: "Tested" }],
    plan: "1. Step",
    notes: "Noted",
    summary: "Done",
    comments: [{ body: "Looks good", author: "pi", created: "2026-12-10T10:00:00Z" }],
    references: ["src/a.ts"],
  });

  await ask({ project: "W1", task: "TASK-2" });
  const big = messages("backlog_task_detail")[1]!;
  expect(messageBytes(big)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
  expect((big.content as PhoneTaskDetail).description?.endsWith(" [trimmed]")).toBe(true);
  expect((big.content as PhoneTaskDetail).plan).toBe("Short");

  await ask({ project: "W1", task: "TASK-3" });
  await ask({ project: "W2", task: "TASK-1" });
  const problems = messages("backlog_task_detail")
    .slice(2)
    .map((m) => m.content.problem);
  expect(problems).toEqual([
    { kind: "not_found", message: "Task TASK-3 not found." },
    { kind: "not_found", message: "This project has no backlog." },
  ]);

  const count = fake.sent.length;
  await ask({ project: "W1", task: "nope" });
  await ask({ task: "TASK-1" });
  expect(fake.sent).toHaveLength(count);
});

test("a slower earlier task read never replaces a later one", async () => {
  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = [repo("W1", "pi-gui", true)];
  const resolvers: ((value: BacklogResult<BacklogTaskDetail>) => void)[] = [];
  fake.host.backlog.getTask = () =>
    new Promise((resolve) => {
      resolvers.push(resolve);
    });
  receive({ type: "backlog_task_request", content: { project: "W1", task: "TASK-1" } });
  await settle();
  receive({ type: "backlog_task_request", content: { project: "W1", task: "TASK-1" } });
  await settle();
  expect(resolvers).toHaveLength(2);
  resolvers[1]!({ ok: true, value: detail({ description: "new" }) });
  await settle();
  resolvers[0]!({ ok: true, value: detail({ description: "old" }) });
  await settle();
  const sent = messages("backlog_task_detail");
  expect(sent).toHaveLength(1);
  expect(sent[0]!.content.description).toBe("new");
});

test("a task too large for one page is cut to fit", () => {
  const list: BacklogTaskList = {
    statuses: ["To Do", "Done"],
    tasks: [summary(1, { title: "x".repeat(66000) }), summary(2, { title: "Two" })],
  };
  const pages = backlogListMessages("W1", 1, list).map(
    (m) => m as Extract<Message, { type: "backlog_list" }>,
  );
  for (const page of pages) {
    expect(messageBytes(page)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
    expect(page.content.total).toBe(2);
  }
  const all = pages.flatMap((page) => page.content.tasks ?? []);
  expect(all[0]!.id).toBe("TASK-1");
  expect(all[0]!.title.startsWith("x")).toBe(true);
  expect(all[0]!.title.endsWith(" [trimmed]")).toBe(true);
  expect(all[1]!.title).toBe("Two");
  expect(list.tasks[0]!.title).toBe("x".repeat(66000));
});

test("the projects reply fits one message", async () => {
  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = Array.from({ length: 400 }, (_, i) =>
    repo(`W${i}`, "\u{1F680}".repeat(120), true),
  );
  receive({ type: "backlog_projects_request" });
  await settle();
  const sent = messages("backlog_projects");
  expect(sent).toHaveLength(1);
  expect(messageBytes(sent[0]!)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
  const projects = sent[0]!.content.projects ?? [];
  expect(projects.length).toBeGreaterThan(0);
  expect(projects.length).toBeLessThan(400);
  expect(projects.map((p) => p.id)).toEqual(projects.map((_, i) => `W${i}`));
});

type ListMessage = Extract<Message, { type: "backlog_list" }>;

test("every list page fits whatever the task sizes", () => {
  const small = (n: number, title = "Small"): BacklogTaskSummary => ({
    id: `TASK-${n}`,
    title,
    status: "To Do",
    labels: [],
    dependencies: [],
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    isReady: false,
  });
  const statuses = ["To Do", "Done"];
  const tasks = Array.from({ length: 11 }, (_, i) => small(i + 1));
  const first = backlogListMessages("W1", 1, {
    statuses,
    tasks: [...tasks.slice(0, 10), small(11, "")],
  })[0] as ListMessage;
  const lastEmpty = phoneBacklogTasks([small(11, "")])[0]!;
  const overhead = messageBytes({
    type: "backlog_list",
    content: {
      project: "W1",
      revision: 1,
      start: 0,
      total: 11,
      statuses,
      tasks: [{ ...lastEmpty, rank: 10 }],
    },
  });
  expect(first.content.total).toBe(11);
  for (let delta = -40; delta <= 40; delta += 1) {
    const title = "x".repeat(MAX_PLAINTEXT_BYTES - overhead + delta);
    const pages = backlogListMessages("W1", 1, {
      statuses,
      tasks: [...tasks.slice(0, 10), small(11, title)],
    }) as ListMessage[];
    for (const page of pages) {
      expect(messageBytes(page), `delta ${delta} start ${page.content.start}`).toBeLessThanOrEqual(
        MAX_PLAINTEXT_BYTES,
      );
    }
    const ids = pages.flatMap((page) => (page.content.tasks ?? []).map((task) => task.id));
    expect(ids).toEqual(tasks.map((task) => task.id));
  }
});

test("every problem page fits whatever the statuses and the error say", async () => {
  const task = (extra: Partial<BacklogTaskSummary> = {}) => summary(1, { title: "One", ...extra });
  const [statusesPage] = backlogListMessages("W1", 1, {
    statuses: ["s".repeat(66000)],
    tasks: [task()],
  }) as ListMessage[];
  expect(statusesPage!.content.problem).toEqual({
    kind: "cli_error",
    message: STATUSES_TOO_LONG,
  });
  expect(statusesPage!.content.statuses ?? []).toEqual([]);
  expect(messageBytes(statusesPage!)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);

  const heavy = backlogListMessages("W1", 1, {
    statuses: ["To Do", "Done"],
    tasks: [task({ labels: Array.from({ length: 2000 }, (_, i) => `${i}`.padEnd(64, "l")) })],
  }) as ListMessage[];
  expect(heavy).toHaveLength(1);
  expect(heavy[0]!.content.problem).toEqual({ kind: "cli_error", message: LIST_TASK_TOO_LARGE });
  expect(messageBytes(heavy[0]!)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);

  const { fake, messages, receive, settle } = setup();
  fake.backlog.repositories = [repo("W1", "pi-gui", true)];
  fake.backlog.lists.set("W1", new Error("e".repeat(100000)));
  receive({ type: "backlog_watch", content: { project: "W1" } });
  await settle();
  const pages = messages("backlog_list");
  expect(pages).toHaveLength(1);
  expect(pages[0]!.content.problem?.kind).toBe("cli_error");
  expect(messageBytes(pages[0]!)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
});

test("a request with an over-long project or task id gets no answer", async () => {
  const { fake, receive, settle } = setup();
  const long = "W".repeat(300);
  fake.backlog.repositories = [repo(long, "long", true), repo("W1", "pi-gui", true)];
  receive({ type: "backlog_watch", content: { project: long } });
  receive({ type: "backlog_task_request", content: { project: long, task: "TASK-1" } });
  receive({
    type: "backlog_task_request",
    content: { project: "W1", task: `TASK-${"1".repeat(300)}` },
  });
  await settle();
  expect(fake.sent).toHaveLength(0);
  expect(fake.backlog.watches).toEqual([]);
});
