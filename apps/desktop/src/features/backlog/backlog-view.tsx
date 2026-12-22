import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { BacklogRepository, BacklogTaskSummary } from "../../../contracts/backlog";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { formatRelativeTime } from "../../lib/string-utils";
import { CheckIcon, ChevronDownIcon, FolderIcon, SearchIcon } from "../../ui/icons";
import { splitStageTitle } from "../../../contracts/stage-title";
import { StageBadge } from "../threads/sidebar";
import { BacklogDetail, type BacklogThread } from "./backlog-detail";
import {
  loadBacklogPrefs,
  saveBacklogPrefs,
  type BacklogLayout,
  type BacklogPrefs,
} from "./backlog-prefs";
import {
  BACKLOG_GROUPINGS,
  BACKLOG_SORTS,
  NO_FILTERS,
  activeFilters,
  applyFilters,
  boardColumns,
  doneStatus,
  filterOptions,
  filterTasks,
  groupTasks,
  hideDone,
  isBlocked,
  subtaskProgress,
  threadsByTaskId,
  titleCase,
  typeChoiceLabels,
  type BacklogFilters,
  type BacklogGroup,
  type BacklogReadiness,
} from "./backlog-view-model";
import {
  useBacklogTask,
  useBacklogTasks,
  type BacklogListState,
  type BacklogProblem,
} from "./use-backlog-data";

/** Asks the view to show a repository and select a task, as the sidebar and top bar do. */
export interface BacklogOpenRequest {
  readonly repositoryId?: string;
  readonly taskId?: string;
  readonly nonce: number;
}

interface BacklogViewProps {
  readonly api: PiDesktopApi;
  readonly repositories: readonly BacklogRepository[];
  readonly onRefreshRepositories: (counts: boolean) => void;
  /** The repository of the selected workspace, preferred when the view opens. */
  readonly defaultRepositoryId?: string;
  readonly request?: BacklogOpenRequest;
  /** Every open thread of every registered repository. */
  readonly threads: readonly BacklogThread[];
  readonly onOpenThread: (thread: BacklogThread) => void;
  readonly onStartThread: (repositoryId: string, prompt: string) => void;
}

let lastShownRepositoryId: string | undefined;

function resolveRepositoryId(
  repositories: readonly BacklogRepository[],
  ...preferred: (string | undefined)[]
): string | undefined {
  const withBacklog = repositories.filter((repository) => repository.hasBacklog);
  for (const id of [...preferred, lastShownRepositoryId]) {
    if (id && withBacklog.some((repository) => repository.id === id)) return id;
  }
  return withBacklog[0]?.id;
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, close]);
  return ref;
}

function MenuLabel({ children }: { readonly children: ReactNode }) {
  return <div className="backlog-menu__label">{children}</div>;
}

function StatusIcon({ status, done }: { readonly status: string; readonly done: boolean }) {
  const started = status.toLowerCase() === "in progress";
  return (
    <svg
      className="backlog-status-icon"
      data-status={status}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      role="img"
      aria-label={`Status: ${status}`}
    >
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {done ? (
        <path d="M5.2 8.2l2 2 3.6-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      ) : null}
      {started ? <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" /> : null}
    </svg>
  );
}

function PriorityMarker({ priority }: { readonly priority: string | undefined }) {
  const level = priority === "high" ? 3 : priority === "medium" ? 2 : priority === "low" ? 1 : 0;
  return (
    <span
      className="backlog-priority"
      data-priority={priority ?? "none"}
      role="img"
      aria-label={`Priority: ${priority ?? "none"}`}
    >
      {[1, 2, 3].map((bar) => (
        <i key={bar} className={bar <= level ? "backlog-priority__bar--on" : undefined} />
      ))}
    </span>
  );
}

interface TaskMeta {
  readonly blocked: boolean;
  readonly progress: ReturnType<typeof subtaskProgress>;
  readonly stage: ReturnType<typeof splitStageTitle>["stage"];
}

function Labels({ labels, limit }: { readonly labels: readonly string[]; readonly limit: number }) {
  return (
    <>
      {labels.slice(0, limit).map((label) => (
        <span className="backlog-label" key={label}>
          {label}
        </span>
      ))}
      {labels.length > limit ? (
        <span className="backlog-row__more">+{labels.length - limit}</span>
      ) : null}
    </>
  );
}

function Criteria({ task }: { readonly task: BacklogTaskSummary }) {
  if (task.acceptanceCriteriaCount === 0) return null;
  return (
    <span className="backlog-row__criteria" title="Acceptance criteria done">
      <CheckIcon />
      {task.acceptanceCriteriaCompleted}/{task.acceptanceCriteriaCount}
    </span>
  );
}

function TaskRow({
  task,
  meta,
  done,
  selected,
  onSelect,
}: {
  readonly task: BacklogTaskSummary;
  readonly meta: TaskMeta;
  readonly done: boolean;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
}) {
  return (
    <div
      className={`backlog-row${selected ? " backlog-row--selected" : ""}`}
      role="option"
      aria-selected={selected}
      data-task-id={task.id}
      onClick={() => onSelect(task.id)}
    >
      <PriorityMarker priority={task.priority} />
      <span className="backlog-row__id">{task.id}</span>
      <StatusIcon status={task.status} done={done} />
      <span className="backlog-row__title" title={task.title}>
        {task.title}
      </span>
      <span className="backlog-row__meta">
        {meta.blocked ? <span className="backlog-row__blocked">Blocked</span> : null}
        {task.type ? <span className="backlog-row__type">{titleCase(task.type)}</span> : null}
        {task.parentTaskId ? (
          <span className="backlog-row__parent" title="Parent epic">
            {task.parentTaskId}
          </span>
        ) : null}
        {meta.progress ? (
          <span className="backlog-row__subtasks" title="Subtasks done">
            {meta.progress.done}/{meta.progress.total} subtasks
          </span>
        ) : null}
        <Labels labels={task.labels} limit={2} />
        <Criteria task={task} />
        {meta.stage ? <StageBadge stage={meta.stage} /> : null}
        <span className="backlog-row__time">
          {formatRelativeTime(task.updatedAt ?? task.createdAt ?? "")}
        </span>
      </span>
    </div>
  );
}

function TaskCard({
  task,
  meta,
  selected,
  onSelect,
}: {
  readonly task: BacklogTaskSummary;
  readonly meta: TaskMeta;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
}) {
  return (
    <div
      className={`backlog-card${selected ? " backlog-card--selected" : ""}`}
      role="option"
      aria-selected={selected}
      data-task-id={task.id}
      onClick={() => onSelect(task.id)}
    >
      <div className="backlog-card__top">
        <span className="backlog-row__id">{task.id}</span>
        <PriorityMarker priority={task.priority} />
        {meta.blocked ? <span className="backlog-row__blocked">Blocked</span> : null}
        {meta.stage ? <StageBadge stage={meta.stage} /> : null}
      </div>
      <div className="backlog-card__title">{task.title}</div>
      <div className="backlog-card__meta">
        <Labels labels={task.labels} limit={2} />
        <Criteria task={task} />
      </div>
    </div>
  );
}

type FilterGroup = "Type" | "Priority" | "Label" | "Milestone" | "Readiness";

interface FilterChoice {
  readonly key: string;
  readonly group: FilterGroup;
  readonly label: string;
  readonly active: boolean;
  readonly toggle: (filters: BacklogFilters) => BacklogFilters;
}

const READINESS_CHOICES: readonly { readonly value: BacklogReadiness; readonly label: string }[] = [
  { value: "ready", label: "Ready" },
  { value: "blocked", label: "Blocked" },
];

function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

function filterChoices(
  filters: BacklogFilters,
  options: ReturnType<typeof filterOptions>,
): FilterChoice[] {
  const typeLabels = typeChoiceLabels(options.types);
  return [
    {
      key: "type-flag:epic",
      group: "Type",
      label: "Epic",
      active: filters.epics,
      toggle: (current) => ({ ...current, epics: !current.epics }),
    },
    ...options.types.map((value, index) => ({
      key: `Type:${value}`,
      group: "Type" as const,
      label: typeLabels[index]!,
      active: filters.types.includes(value),
      toggle: (current: BacklogFilters) => ({ ...current, types: toggled(current.types, value) }),
    })),
    ...options.priorities.map((value) => ({
      key: `Priority:${value}`,
      group: "Priority" as const,
      label: titleCase(value),
      active: filters.priorities.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        priorities: toggled(current.priorities, value),
      }),
    })),
    ...options.labels.map((value) => ({
      key: `Label:${value}`,
      group: "Label" as const,
      label: value,
      active: filters.labels.includes(value),
      toggle: (current: BacklogFilters) => ({ ...current, labels: toggled(current.labels, value) }),
    })),
    ...options.milestones.map((value) => ({
      key: `Milestone:${value}`,
      group: "Milestone" as const,
      label: value,
      active: filters.milestones.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        milestones: toggled(current.milestones, value),
      }),
    })),
    ...READINESS_CHOICES.map(({ value, label }) => ({
      key: `Readiness:${value}`,
      group: "Readiness" as const,
      label,
      active: filters.readiness.includes(value),
      toggle: (current: BacklogFilters) => ({
        ...current,
        readiness: toggled(current.readiness, value),
      }),
    })),
  ];
}

const FILTER_GROUPS: readonly FilterGroup[] = [
  "Type",
  "Priority",
  "Label",
  "Milestone",
  "Readiness",
];

function ProblemPanel({ problem }: { readonly problem: BacklogProblem }) {
  if (problem.kind === "cli-missing") {
    return (
      <div className="backlog-empty" role="alert" data-testid="backlog-problem">
        <p className="backlog-empty__title">Backlog.md CLI not found</p>
        <p>The Backlog view reads tasks through the backlog command. Install it with:</p>
        <code className="backlog-empty__command">npm i -g backlog.md</code>
      </div>
    );
  }
  return (
    <div className="backlog-empty" role="alert" data-testid="backlog-problem">
      <p className="backlog-empty__title">Could not read the backlog</p>
      <p className="backlog-empty__message">{problem.message}</p>
    </div>
  );
}

export function BacklogView({
  api,
  repositories,
  onRefreshRepositories,
  defaultRepositoryId,
  request,
  threads,
  onOpenThread,
  onStartThread,
}: BacklogViewProps) {
  const [repositoryId, setRepositoryId] = useState<string | undefined>(() =>
    resolveRepositoryId(repositories, request?.repositoryId, defaultRepositoryId),
  );
  const [prefs, setPrefs] = useState<BacklogPrefs>(loadBacklogPrefs);
  const [query, setQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | undefined>();
  const [pendingTaskId, setPendingTaskId] = useState<string | undefined>(request?.taskId);
  const [notice, setNotice] = useState<string | undefined>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!repositoryId || !repositories.some((r) => r.id === repositoryId && r.hasBacklog)) {
      setRepositoryId(resolveRepositoryId(repositories, defaultRepositoryId));
    }
  }, [repositories, repositoryId, defaultRepositoryId]);

  useEffect(() => {
    if (repositoryId) lastShownRepositoryId = repositoryId;
  }, [repositoryId]);

  const lastRequestNonce = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!request || lastRequestNonce.current === request.nonce) return;
    lastRequestNonce.current = request.nonce;
    const target = resolveRepositoryId(repositories, request.repositoryId);
    if (target) setRepositoryId(target);
    setPendingTaskId(request.taskId);
    setSelectedTaskId(undefined);
    setNotice(undefined);
  }, [request, repositories]);

  const updatePrefs = useCallback((patch: Partial<BacklogPrefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      saveBacklogPrefs(next);
      return next;
    });
  }, []);

  const { state: listState, revision } = useBacklogTasks(api, repositoryId);
  const ready: Extract<BacklogListState, { status: "ready" }> | undefined =
    listState?.status === "ready" && listState.repositoryId === repositoryId
      ? listState
      : undefined;
  const tasks = useMemo(() => ready?.list.tasks ?? [], [ready]);
  const statuses = useMemo(() => ready?.list.statuses ?? [], [ready]);
  const done = doneStatus(statuses);
  const repository = repositories.find((entry) => entry.id === repositoryId);

  const repositoryThreads = useMemo(
    () => threads.filter((thread) => thread.repositoryId === repositoryId),
    [threads, repositoryId],
  );
  const threadsByTask = useMemo(() => threadsByTaskId(repositoryThreads), [repositoryThreads]);

  /**
   * Selects a task opened from outside its row (sidebar, top bar, a dependency), first undoing
   * whatever hides that row: a search that does not match it, or done tasks being hidden.
   */
  const options = useMemo(() => filterOptions(tasks), [tasks]);
  const active = useMemo(() => activeFilters(prefs.filters, options), [prefs.filters, options]);

  const reveal = useCallback(
    (taskId: string) => {
      const found = tasks.find((task) => task.id.toLowerCase() === taskId.toLowerCase());
      if (!found) {
        setSelectedTaskId(undefined);
        setNotice(`${taskId} was not found in ${repository?.name ?? "this repository"}`);
        return;
      }
      setNotice(undefined);
      if (filterTasks([found], query).length === 0) setQuery("");
      if (applyFilters([found], active, tasks, statuses).length === 0) {
        updatePrefs({ filters: NO_FILTERS });
      }
      if (found.status === done && !prefs.showDone) updatePrefs({ showDone: true });
      setSelectedTaskId(found.id);
    },
    [tasks, statuses, active, repository?.name, query, done, prefs.showDone, updatePrefs],
  );

  useEffect(() => {
    if (!pendingTaskId || !ready) return;
    setPendingTaskId(undefined);
    reveal(pendingTaskId);
  }, [pendingTaskId, ready, reveal]);

  const selectedTask = tasks.find((task) => task.id === selectedTaskId);
  const detail = useBacklogTask(
    api,
    selectedTask ? repositoryId : undefined,
    selectedTask?.id,
    revision,
  );

  const searched = useMemo(
    () =>
      hideDone(
        applyFilters(filterTasks(tasks, query), active, tasks, statuses),
        statuses,
        prefs.showDone,
      ),
    [tasks, query, active, statuses, prefs.showDone],
  );
  const groups: readonly BacklogGroup[] = useMemo(
    () =>
      prefs.layout === "board"
        ? boardColumns(searched, statuses, prefs.sort, prefs.showDone)
        : groupTasks(searched, prefs.grouping, statuses, prefs.sort, tasks),
    [searched, tasks, statuses, prefs],
  );
  const order = useMemo(
    () => groups.flatMap((group) => group.tasks.map((task) => task.id)),
    [groups],
  );

  const metaFor = useCallback(
    (task: BacklogTaskSummary): TaskMeta => ({
      blocked: isBlocked(task, tasks, statuses),
      progress: subtaskProgress(task, tasks, statuses),
      stage: splitStageTitle(threadsByTask.get(task.id.toLowerCase())?.[0]?.title ?? "").stage,
    }),
    [tasks, statuses, threadsByTask],
  );

  useEffect(() => {
    if (!selectedTaskId) return;
    listRef.current
      ?.querySelector(`[data-task-id="${CSS.escape(selectedTaskId)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedTaskId, prefs.layout]);

  const select = useCallback((taskId: string | undefined) => {
    setNotice(undefined);
    setSelectedTaskId(taskId);
  }, []);

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && selectedTaskId) {
      event.preventDefault();
      select(undefined);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (order.length === 0) return;
    const index = selectedTaskId ? order.indexOf(selectedTaskId) : -1;
    const next =
      event.key === "ArrowDown"
        ? Math.min(order.length - 1, index + 1)
        : Math.max(0, index < 0 ? 0 : index - 1);
    select(order[next]);
  };

  const openPicker = () => {
    setPickerOpen(true);
    onRefreshRepositories(true);
  };
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const closeSort = useCallback(() => setSortOpen(false), []);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  const pickerRef = useDismiss(pickerOpen, closePicker);
  const sortRef = useDismiss(sortOpen, closeSort);
  const filterRef = useDismiss(filterOpen, closeFilter);

  const chooseRepository = (id: string) => {
    setPickerOpen(false);
    if (id === repositoryId) return;
    setRepositoryId(id);
    setSelectedTaskId(undefined);
    setPendingTaskId(undefined);
    setNotice(undefined);
    setQuery("");
  };

  const startThread = () => {
    if (!selectedTask || !repositoryId) return;
    onStartThread(repositoryId, `Pick up ${selectedTask.id}: ${selectedTask.title}`);
  };

  const choices = useMemo(() => filterChoices(active, options), [active, options]);
  const activeChoices = choices.filter((choice) => choice.active);
  const toggleChoice = (choice: FilterChoice) => updatePrefs({ filters: choice.toggle(active) });

  const sortLabel = BACKLOG_SORTS.find((sort) => sort.id === prefs.sort)?.label ?? "Sort";
  const inProgress = tasks.filter((task) => task.status.toLowerCase() === "in progress").length;
  const subtitle = ready
    ? `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} · ${inProgress} in progress`
    : "";

  const renderLayoutButton = (layout: BacklogLayout, label: string, glyph: ReactNode) => (
    <button
      type="button"
      className={`backlog-layout__button${prefs.layout === layout ? " backlog-layout__button--active" : ""}`}
      aria-label={label}
      aria-pressed={prefs.layout === layout}
      onClick={() => updatePrefs({ layout })}
    >
      {glyph}
    </button>
  );

  let body: ReactNode;
  if (!repositoryId) {
    body = (
      <div className="backlog-empty" data-testid="backlog-empty">
        <p className="backlog-empty__title">No backlog yet</p>
        <p>None of your folders has a Backlog.md backlog.</p>
      </div>
    );
  } else if (listState?.status === "error" && listState.repositoryId === repositoryId) {
    body = <ProblemPanel problem={listState.problem} />;
  } else if (!ready) {
    body = (
      <p className="backlog-empty" role="status">
        Loading tasks...
      </p>
    );
  } else if (searched.length === 0 && prefs.layout !== "board") {
    body = (
      <p className="backlog-empty" role="status" data-testid="backlog-no-tasks">
        {tasks.length === 0 ? "No tasks yet" : "No tasks match"}
      </p>
    );
  } else if (prefs.layout === "board") {
    body = (
      <>
        {searched.length === 0 ? (
          <p className="backlog-board__empty" role="status" data-testid="backlog-no-tasks">
            {tasks.length === 0 ? "No tasks yet" : "No tasks match"}
          </p>
        ) : null}
        <div className="backlog-board" data-testid="backlog-board">
          {groups.map((group) => (
            <section
              className="backlog-column"
              key={group.key}
              data-column={group.label}
              aria-label={group.label}
            >
              <header className="backlog-column__header">
                <StatusIcon status={group.label} done={group.label === done} />
                <span className="backlog-group__name">{group.label}</span>
                <span className="backlog-group__count">{group.tasks.length}</span>
              </header>
              <div className="backlog-column__cards">
                {group.tasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    meta={metaFor(task)}
                    selected={task.id === selectedTaskId}
                    onSelect={select}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </>
    );
  } else {
    body = (
      <div className="backlog-groups" data-testid="backlog-list">
        {groups.map((group) => (
          <section
            className="backlog-group"
            key={group.key}
            data-group={group.label}
            role="group"
            aria-label={group.label}
          >
            {prefs.grouping !== "none" ? (
              <header className="backlog-group__header">
                <span className="backlog-group__name">{group.label}</span>
                <span className="backlog-group__count">{group.tasks.length}</span>
              </header>
            ) : null}
            {group.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                meta={metaFor(task)}
                done={task.status === done}
                selected={task.id === selectedTaskId}
                onSelect={select}
              />
            ))}
          </section>
        ))}
      </div>
    );
  }

  return (
    <section className="backlog-view" data-testid="backlog-view">
      <div className="backlog-main">
        <header className="backlog-header">
          <div className="backlog-header__title">
            <h1 className="backlog-title">Backlog</h1>
            <div className="backlog-picker" ref={pickerRef}>
              <button
                className="backlog-picker__button"
                type="button"
                data-testid="backlog-repo-picker"
                aria-haspopup="menu"
                aria-expanded={pickerOpen}
                aria-label={`Repository: ${repository?.name ?? "none"}`}
                disabled={repositories.length === 0}
                onClick={() => (pickerOpen ? closePicker() : openPicker())}
              >
                <FolderIcon />
                <span>{repository?.name ?? "No repository"}</span>
                <ChevronDownIcon />
              </button>
              {pickerOpen ? (
                <div
                  className="workspace-menu review-menu__popover review-menu__popover--start backlog-menu"
                  role="menu"
                  aria-label="Repository"
                  onKeyDown={(event) => {
                    if (event.key === "Escape") closePicker();
                  }}
                >
                  {repositories.map((entry) => (
                    <button
                      key={entry.id}
                      className="workspace-menu__item review-menu__item backlog-menu__item"
                      type="button"
                      role="menuitemradio"
                      aria-checked={entry.id === repositoryId}
                      disabled={!entry.hasBacklog}
                      onClick={() => chooseRepository(entry.id)}
                    >
                      <span className="backlog-menu__name">{entry.name}</span>
                      <span className="backlog-menu__detail">
                        {entry.hasBacklog
                          ? entry.taskCount === undefined
                            ? ""
                            : `${entry.taskCount} tasks · ${entry.inProgressCount ?? 0} in progress`
                          : "No backlog"}
                      </span>
                      {entry.id === repositoryId ? <CheckIcon /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <p className="backlog-subtitle">{subtitle}</p>
        </header>

        <div className="backlog-toolbar">
          <label className="backlog-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search tasks"
              aria-label="Search tasks"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div
            className="backlog-filter"
            ref={filterRef}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeFilter();
            }}
          >
            <button
              className="backlog-sort__button"
              type="button"
              data-testid="backlog-filter"
              aria-haspopup="menu"
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((open) => !open)}
            >
              <span>Filter</span>
              <ChevronDownIcon />
            </button>
            {filterOpen ? (
              <div
                className="workspace-menu review-menu__popover review-menu__popover--start backlog-menu"
                role="menu"
                aria-label="Filter"
              >
                {FILTER_GROUPS.map((group) => {
                  const groupChoices = choices.filter((choice) => choice.group === group);
                  if (groupChoices.length === 0) return null;
                  return (
                    <div key={group}>
                      <MenuLabel>{group}</MenuLabel>
                      <div role="group" aria-label={group}>
                        {groupChoices.map((choice) => (
                          <button
                            key={choice.key}
                            className="workspace-menu__item review-menu__item backlog-menu__item"
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={choice.active}
                            onClick={() => toggleChoice(choice)}
                          >
                            <span>{choice.label}</span>
                            {choice.active ? <CheckIcon /> : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="backlog-sort" ref={sortRef}>
            <button
              className="backlog-sort__button"
              type="button"
              data-testid="backlog-sort"
              aria-haspopup="menu"
              aria-expanded={sortOpen}
              onClick={() => setSortOpen((open) => !open)}
            >
              <span>{sortLabel}</span>
              <ChevronDownIcon />
            </button>
            {sortOpen ? (
              <div
                className="workspace-menu review-menu__popover review-menu__popover--start backlog-menu"
                role="menu"
                aria-label="Sort and group"
                onKeyDown={(event) => {
                  if (event.key === "Escape") closeSort();
                }}
              >
                <MenuLabel>Sort by</MenuLabel>
                <div role="group" aria-label="Sort by">
                  {BACKLOG_SORTS.map((sort) => (
                    <button
                      key={sort.id}
                      className="workspace-menu__item review-menu__item backlog-menu__item"
                      type="button"
                      role="menuitemradio"
                      aria-checked={prefs.sort === sort.id}
                      onClick={() => {
                        updatePrefs({ sort: sort.id });
                        setSortOpen(false);
                      }}
                    >
                      <span>{sort.label}</span>
                      {prefs.sort === sort.id ? <CheckIcon /> : null}
                    </button>
                  ))}
                </div>
                <div className="review-menu__divider" role="separator" />
                <MenuLabel>Group by</MenuLabel>
                <div role="group" aria-label="Group by">
                  {BACKLOG_GROUPINGS.map((grouping) => (
                    <button
                      key={grouping.id}
                      className="workspace-menu__item review-menu__item backlog-menu__item"
                      type="button"
                      role="menuitemradio"
                      aria-checked={prefs.grouping === grouping.id}
                      disabled={prefs.layout === "board"}
                      onClick={() => {
                        updatePrefs({ grouping: grouping.id });
                        setSortOpen(false);
                      }}
                    >
                      <span>{grouping.label}</span>
                      {prefs.grouping === grouping.id ? <CheckIcon /> : null}
                    </button>
                  ))}
                </div>
                <div className="review-menu__divider" role="separator" />
                <button
                  className="workspace-menu__item review-menu__item backlog-menu__item"
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={prefs.showDone}
                  onClick={() => {
                    updatePrefs({ showDone: !prefs.showDone });
                    setSortOpen(false);
                  }}
                >
                  <span>Show done tasks</span>
                  {prefs.showDone ? <CheckIcon /> : null}
                </button>
              </div>
            ) : null}
          </div>
          <div className="backlog-layout" role="group" aria-label="Layout">
            {renderLayoutButton(
              "list",
              "List layout",
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" />
              </svg>,
            )}
            {renderLayoutButton(
              "board",
              "Board layout",
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path
                  d="M3 3v10M8 3v7M13 3v10"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>,
            )}
          </div>
        </div>

        {activeChoices.length > 0 ? (
          <div className="backlog-filter-chips" data-testid="backlog-filter-chips">
            {activeChoices.map((choice) => (
              <button
                key={choice.key}
                className="backlog-filter-chip"
                type="button"
                aria-label={`Remove filter ${choice.group}: ${choice.label}`}
                onClick={() => toggleChoice(choice)}
              >
                {choice.group}: {choice.label}
              </button>
            ))}
            <button
              className="backlog-filter-chips__clear"
              type="button"
              onClick={() => updatePrefs({ filters: NO_FILTERS })}
            >
              Clear all
            </button>
          </div>
        ) : null}

        {notice ? (
          <p className="backlog-notice" role="status" data-testid="backlog-notice">
            {notice}
          </p>
        ) : null}

        <div
          className="backlog-scroll"
          ref={listRef}
          role="listbox"
          aria-label="Tasks"
          tabIndex={0}
          onKeyDown={onListKeyDown}
        >
          {body}
        </div>
      </div>
      {selectedTask ? (
        <BacklogDetail
          summary={selectedTask}
          detail={detail}
          tasks={tasks}
          statuses={statuses}
          threads={threadsByTask.get(selectedTask.id.toLowerCase()) ?? []}
          onClose={() => select(undefined)}
          onSelectTask={reveal}
          onOpenThread={onOpenThread}
          onStartThread={startThread}
        />
      ) : null}
    </section>
  );
}
