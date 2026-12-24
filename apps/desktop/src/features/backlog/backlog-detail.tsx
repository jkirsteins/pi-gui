import type { ReactNode } from "react";
import type { BacklogTaskFull, BacklogTaskSummary } from "../../../contracts/backlog";
import { formatRelativeTime } from "../../lib/string-utils";
import { BacklogMarkdown } from "./backlog-markdown";
import { splitStageTitle } from "../../../contracts/stage-title";
import { StageBadge } from "../threads/sidebar";
import { CloseIcon } from "../../ui/icons";
import type { BacklogDetailState, BacklogLoadProblem } from "./use-backlog-data";
import { doneStatus, sortTasks } from "../../../contracts/backlog-view-model";

export interface BacklogThread {
  readonly repositoryId: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly title: string;
  readonly lastActiveAt: string;
}

interface BacklogDetailProps {
  readonly summary: BacklogTaskSummary;
  readonly detail: BacklogDetailState | undefined;
  readonly tasks: readonly BacklogTaskSummary[];
  readonly statuses: readonly string[];
  /** Threads working on this task, newest first. */
  readonly threads: readonly BacklogThread[];
  readonly onClose: () => void;
  readonly onSelectTask: (taskId: string) => void;
  readonly onOpenThread: (thread: BacklogThread) => void;
  readonly onStartThread: () => void;
}

function formatDate(value: string | undefined): string {
  if (!value) return "Never";
  const time = Date.parse(value);
  return Number.isNaN(time)
    ? value
    : new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function DateValue({ value }: { readonly value: string | undefined }) {
  return value ? <time dateTime={value}>{formatDate(value)}</time> : <>Never</>;
}

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function Section({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
}) {
  return (
    <section className="backlog-detail__section">
      <h3 className="backlog-detail__heading">
        {title}{" "}
        {count !== undefined ? <span className="backlog-detail__count">{count}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function Property({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function TaskLinks({
  ids,
  tasks,
  done,
  onSelectTask,
}: {
  readonly ids: readonly string[];
  readonly tasks: readonly BacklogTaskSummary[];
  readonly done: string | undefined;
  readonly onSelectTask: (taskId: string) => void;
}) {
  if (ids.length === 0) return <>None</>;
  return (
    <span className="backlog-detail__labels">
      {ids.map((id) => {
        const found = tasks.find((task) => task.id.toLowerCase() === id.toLowerCase());
        const open = found !== undefined && found.status !== done;
        return (
          <button
            className={`backlog-dependency${open ? " backlog-dependency--open" : ""}`}
            type="button"
            key={id}
            disabled={!found}
            title={open ? "Not done yet" : undefined}
            onClick={() => found && onSelectTask(found.id)}
          >
            {id}
          </button>
        );
      })}
    </span>
  );
}

function ProblemNotice({ problem }: { readonly problem: BacklogLoadProblem }) {
  return (
    <p className="backlog-detail__problem" role="alert">
      {problem.message}
    </p>
  );
}

export function BacklogDetail({
  summary,
  detail,
  tasks,
  statuses,
  threads,
  onClose,
  onSelectTask,
  onOpenThread,
  onStartThread,
}: BacklogDetailProps) {
  const full: BacklogTaskFull | undefined =
    detail?.status === "ready" && detail.taskId === summary.id ? detail.task : undefined;
  const done = doneStatus(statuses);
  const hasThreads = threads.length > 0;
  const subtaskIds = sortTasks(
    tasks.filter(
      (task) =>
        task.parentTaskId !== undefined &&
        task.parentTaskId.toLowerCase() === summary.id.toLowerCase(),
    ),
    "id",
  ).map((task) => task.id);
  return (
    <aside
      className="backlog-detail"
      aria-label={`Task ${summary.id}`}
      data-testid="backlog-detail"
    >
      <header className="backlog-detail__header">
        <span className="backlog-detail__id" data-testid="backlog-detail-id">
          {summary.id}
        </span>
        <button
          className="icon-button backlog-detail__close"
          type="button"
          aria-label="Close detail"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </header>
      <div className="backlog-detail__scroll">
        <h2 className="backlog-detail__title">{summary.title}</h2>
        <div className="backlog-detail__actions">
          {hasThreads ? (
            <>
              <button
                className="button button--primary"
                type="button"
                onClick={() => onOpenThread(threads[0]!)}
              >
                Open thread
              </button>
              <button className="button" type="button" onClick={onStartThread}>
                New thread
              </button>
            </>
          ) : (
            <button className="button button--primary" type="button" onClick={onStartThread}>
              Start thread
            </button>
          )}
        </div>
        <dl className="backlog-detail__properties">
          <Property label="Status">{summary.status}</Property>
          <Property label="Priority">
            {summary.priority ? titleCase(summary.priority) : "None"}
          </Property>
          <Property label="Type">{summary.type ? titleCase(summary.type) : "None"}</Property>
          <Property label="Milestone">{summary.milestone ?? "None"}</Property>
          <Property label="Labels">
            {summary.labels.length > 0 ? (
              <span className="backlog-detail__labels">
                {summary.labels.map((label) => (
                  <span className="backlog-label" key={label}>
                    {label}
                  </span>
                ))}
              </span>
            ) : (
              "None"
            )}
          </Property>
          <Property label="Depends on">
            <TaskLinks
              ids={summary.dependencies}
              tasks={tasks}
              done={done}
              onSelectTask={onSelectTask}
            />
          </Property>
          {summary.parentTaskId ? (
            <Property label="Parent">
              <TaskLinks
                ids={[summary.parentTaskId]}
                tasks={tasks}
                done={done}
                onSelectTask={onSelectTask}
              />
            </Property>
          ) : null}
          {subtaskIds.length > 0 ? (
            <Property label="Subtasks">
              <TaskLinks ids={subtaskIds} tasks={tasks} done={done} onSelectTask={onSelectTask} />
            </Property>
          ) : null}
          <Property label="Created">
            <DateValue value={summary.createdAt} />
          </Property>
          <Property label="Updated">
            <DateValue value={summary.updatedAt} />
          </Property>
        </dl>

        {hasThreads ? (
          <Section title="Threads" count={threads.length}>
            <ul className="backlog-detail__threads">
              {threads.map((thread) => {
                const parts = splitStageTitle(thread.title);
                return (
                  <li key={`${thread.workspaceId}:${thread.sessionId}`}>
                    <button
                      className="backlog-thread"
                      type="button"
                      onClick={() => onOpenThread(thread)}
                    >
                      <span className="backlog-thread__title">{parts.title}</span>
                      {parts.stage ? <StageBadge stage={parts.stage} /> : null}
                      <span className="backlog-thread__time">
                        {formatRelativeTime(thread.lastActiveAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Section>
        ) : null}

        {detail?.status === "error" && detail.taskId === summary.id ? (
          <ProblemNotice problem={detail.problem} />
        ) : null}
        {full?.description ? (
          <Section title="Description">
            <BacklogMarkdown text={full.description} />
          </Section>
        ) : null}
        {full && full.acceptanceCriteria.length > 0 ? (
          <Section title="Acceptance criteria" count={full.acceptanceCriteria.length}>
            <ul className="backlog-criteria">
              {full.acceptanceCriteria.map((criterion, index) => (
                <li key={`${index}:${criterion.text}`}>
                  <input
                    type="checkbox"
                    checked={criterion.checked}
                    readOnly
                    disabled
                    aria-label={criterion.text}
                  />
                  <span>{criterion.text}</span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {full?.implementationPlan ? (
          <Section title="Implementation plan">
            <BacklogMarkdown text={full.implementationPlan} />
          </Section>
        ) : null}
        {full?.implementationNotes ? (
          <Section title="Implementation notes">
            <BacklogMarkdown text={full.implementationNotes} />
          </Section>
        ) : null}
        {full?.finalSummary ? (
          <Section title="Final summary">
            <BacklogMarkdown text={full.finalSummary} />
          </Section>
        ) : null}
        {full && full.comments.length > 0 ? (
          <Section title="Comments" count={full.comments.length}>
            <ol className="backlog-comments">
              {full.comments.map((comment, index) => (
                <li className="backlog-comment" key={`${index}:${comment.createdAt ?? ""}`}>
                  <div className="backlog-comment__meta">
                    {comment.author ? (
                      <span className="backlog-comment__author">{comment.author}</span>
                    ) : null}
                    {comment.createdAt ? (
                      <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                    ) : null}
                  </div>
                  <BacklogMarkdown text={comment.body} />
                </li>
              ))}
            </ol>
          </Section>
        ) : null}
        {full && full.references.length > 0 ? (
          <Section title="References" count={full.references.length}>
            <ul className="backlog-references">
              {full.references.map((reference) => (
                <li key={reference}>{reference}</li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
    </aside>
  );
}
