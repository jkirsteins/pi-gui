import type { ReactNode } from "react";
import { BellIcon, ChatIcon, CheckIcon, PencilIcon, WarningIcon } from "../../ui/icons";
import type { EventKind } from "./timeline-events";

const ICONS: Record<EventKind, () => ReactNode> = {
  thread: ChatIcon,
  decision: CheckIcon,
  question: PencilIcon,
  system: BellIcon,
};

/** The one box every transcript event is drawn in, colored by its kind. */
export function EventBox({
  kind,
  label,
  preview,
  trailing,
  extra,
  intro,
  failure,
  running,
  expanded,
  onToggle,
  toggleTestId = "event-box-toggle",
  labelTestId,
  previewTestId,
  className,
  attributes,
  children,
}: {
  readonly kind: EventKind;
  readonly label: string;
  readonly preview: ReactNode;
  /** Stays in view after the preview, however long that is. */
  readonly trailing?: ReactNode;
  /** Header parts between the label and the preview. */
  readonly extra?: ReactNode;
  /** Lines above the header. */
  readonly intro?: ReactNode;
  readonly failure?: string;
  /** Set while the call runs; holds its progress text. */
  readonly running?: { readonly detail?: string };
  readonly expanded?: boolean;
  /** Left out: the box cannot collapse and always shows its body. */
  readonly onToggle?: () => void;
  readonly toggleTestId?: string;
  readonly labelTestId?: string;
  readonly previewTestId?: string;
  readonly className?: string;
  readonly attributes?: Readonly<Record<`data-${string}`, string | undefined>>;
  readonly children?: ReactNode;
}) {
  const Icon = ICONS[kind];
  const header = (
    <>
      <span className="event-box__icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="event-box__label" data-testid={labelTestId}>
        {label}
      </span>
      {extra}
      <span className="event-box__preview" data-testid={previewTestId}>
        {preview}
      </span>
      {trailing ? <span className="event-box__trailing">{trailing}</span> : null}
      {running ? (
        <span className="event-box__running">
          <span className="event-box__pip" aria-hidden="true" />
          {running.detail ?? "running"}
        </span>
      ) : null}
    </>
  );
  return (
    <article
      className={`timeline-item event-box${className ? ` ${className}` : ""}`}
      data-event-kind={kind}
      {...attributes}
    >
      {intro}
      {onToggle ? (
        <button
          type="button"
          className="event-box__header"
          data-testid={toggleTestId}
          aria-expanded={expanded === true}
          onClick={onToggle}
        >
          {header}
        </button>
      ) : (
        <div className="event-box__header">{header}</div>
      )}
      {failure ? (
        <div className="event-box__failure" data-testid="event-box-failure">
          <span className="event-box__failure-icon" aria-hidden="true">
            <WarningIcon />
          </span>
          <span
            className={`event-box__failure-text${expanded ? "" : " event-box__failure-text--clamped"}`}
          >
            <strong>Not done</strong> {failure}
          </span>
        </div>
      ) : null}
      {!onToggle || expanded ? children : null}
    </article>
  );
}
