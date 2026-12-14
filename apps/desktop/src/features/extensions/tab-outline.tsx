import { useId, useLayoutEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import type {
  HostUiBadgeTone,
  HostUiOutline,
  HostUiOutlineGroup,
  HostUiOutlineItem,
  HostUiTextChange,
} from "@pi-gui/session-driver";
import { ChevronRightIcon } from "../../ui/icons";
import { MessageMarkdown } from "../conversation/message-markdown";
import { useSpecLayout } from "./spec-layout-preference";
import { TextChangeView } from "./text-change-view";

/** Below this card body width the two panes are too cramped, so the folded layout shows. */
const PANES_MIN_WIDTH = 640;

/** The card body remounts on a tab switch, so the element is tracked by a callback ref. */
export function useShowsPanes(outlined: boolean): {
  readonly bodyRef: (element: HTMLDivElement | null) => void;
  readonly panes: boolean;
} {
  const layout = useSpecLayout();
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!body) return;
    setWidth(body.clientWidth);
    const observer = new ResizeObserver(() => setWidth(body.clientWidth));
    observer.observe(body);
    return () => observer.disconnect();
  }, [body]);
  return { bodyRef: setBody, panes: outlined && layout === "outline" && width >= PANES_MIN_WIDTH };
}

/** True when any group, item or detail of the outline carries a text change. */
export function hasTextChange(outline: HostUiOutline): boolean {
  return outline.groups.some(
    (group) =>
      group.change !== undefined ||
      group.items.some(
        (item) => item.change !== undefined || item.details.some((d) => d.change !== undefined),
      ),
  );
}

function EntryText({
  entry,
  source,
}: {
  readonly entry: { readonly markdown: string; readonly change?: HostUiTextChange };
  readonly source: boolean;
}) {
  if (entry.change && !source) return <TextChangeView change={entry.change} />;
  return entry.markdown ? <MessageMarkdown text={entry.markdown} /> : null;
}

function countLabel(outline: HostUiOutline, count: number): string {
  return `${count} ${count === 1 ? outline.detailNoun.one : outline.detailNoun.other}`;
}

function Badge({
  item,
}: {
  readonly item: { readonly badge?: string; readonly badgeTone?: HostUiBadgeTone };
}) {
  if (!item.badge) return null;
  const tone = item.badgeTone ? ` tab-outline__badge--${item.badgeTone}` : "";
  return <span className={`tab-outline__badge${tone}`}>{item.badge}</span>;
}

export function FoldedOutline({
  outline,
  source,
}: {
  readonly outline: HostUiOutline;
  readonly source: boolean;
}) {
  const baseId = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const foldable = outline.groups.flatMap((group, g) =>
    group.items.flatMap((item, i) => (item.details.length ? [`${g}.${i}`] : [])),
  );
  const allOpen = foldable.length > 0 && foldable.every((key) => open.has(key));
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div className="tab-outline">
      {foldable.length ? (
        <div className="tab-outline__bar">
          <button
            className="tab-outline__expand-all"
            type="button"
            onClick={() => setOpen(allOpen ? new Set() : new Set(foldable))}
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>
      ) : null}
      {outline.groups.map((group, g) => (
        <section className="tab-outline__group" key={g}>
          <h3>{group.title}</h3>
          {group.markdown || group.change ? (
            <div className="tab-outline__group-text">
              <EntryText entry={group} source={source} />
            </div>
          ) : null}
          {group.items.map((item, i) => {
            const key = `${g}.${i}`;
            const isOpen = open.has(key);
            const regionId = `${baseId}-${key}`;
            return (
              <div className="tab-outline__item" key={i}>
                <h4>
                  {item.title} <Badge item={item} />
                </h4>
                <EntryText entry={item} source={source} />
                {item.details.length ? (
                  <>
                    <button
                      aria-controls={regionId}
                      aria-expanded={isOpen}
                      className="tab-outline__fold"
                      type="button"
                      onClick={() => toggle(key)}
                    >
                      <span
                        className={`tab-outline__chevron${isOpen ? " tab-outline__chevron--open" : ""}`}
                      >
                        <ChevronRightIcon />
                      </span>
                      {countLabel(outline, item.details.length)}
                    </button>
                    <div hidden={!isOpen} id={regionId}>
                      {item.details.map((detail, d) => (
                        <div className="tab-outline__detail" key={d}>
                          <h5>
                            {detail.title} <Badge item={detail} />
                          </h5>
                          <EntryText entry={detail} source={source} />
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export function OutlinePanes({
  outline,
  source,
}: {
  readonly outline: HostUiOutline;
  readonly source: boolean;
}) {
  const baseId = useId();
  const entries = outline.groups.flatMap((group) =>
    group.items.length
      ? group.items.map((item): { group: HostUiOutlineGroup; item?: HostUiOutlineItem } => ({
          group,
          item,
        }))
      : [{ group }],
  );
  const [selected, setSelected] = useState(0);
  const current = entries[selected];

  const select = (index: number) => {
    setSelected(index);
    document.getElementById(`${baseId}-option-${index}`)?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const next =
      event.key === "ArrowDown"
        ? Math.min(index + 1, entries.length - 1)
        : event.key === "ArrowUp"
          ? Math.max(index - 1, 0)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? entries.length - 1
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  let index = 0;
  const option = (optionIndex: number, content: ReactNode) => (
    <div
      aria-selected={optionIndex === selected}
      className="tab-outline__option"
      id={`${baseId}-option-${optionIndex}`}
      key={optionIndex}
      onClick={() => select(optionIndex)}
      onKeyDown={(event) => onKeyDown(event, optionIndex)}
      role="option"
      tabIndex={optionIndex === selected ? 0 : -1}
    >
      {content}
    </div>
  );
  return (
    <div className="tab-outline tab-outline--panes">
      <div aria-label="Requirements" className="tab-outline__list" role="listbox">
        {outline.groups.map((group, g) =>
          group.items.length ? (
            <div aria-labelledby={`${baseId}-group-${g}`} key={g} role="group">
              <div className="tab-outline__list-group" id={`${baseId}-group-${g}`}>
                {group.title}
              </div>
              {group.items.map((item) =>
                option(
                  index++,
                  <>
                    <span className="tab-outline__option-title">{item.title}</span>
                    <Badge item={item} />
                    <span className="tab-outline__option-count">
                      {countLabel(outline, item.details.length)}
                    </span>
                  </>,
                ),
              )}
            </div>
          ) : (
            option(index++, <span className="tab-outline__option-title">{group.title}</span>)
          ),
        )}
      </div>
      {current ? (
        <div
          aria-labelledby={`${baseId}-title-${selected}`}
          className="tab-outline__pane"
          key={selected}
          role="region"
          tabIndex={0}
        >
          {current.item ? (
            <>
              <div className="tab-outline__pane-group">{current.group.title}</div>
              {current.group.markdown || current.group.change ? (
                <div className="tab-outline__group-text">
                  <EntryText entry={current.group} source={source} />
                </div>
              ) : null}
              <h4 id={`${baseId}-title-${selected}`}>
                {current.item.title} <Badge item={current.item} />
              </h4>
              <EntryText entry={current.item} source={source} />
              {current.item.details.length ? (
                <div className="tab-outline__pane-group">
                  {countLabel(outline, current.item.details.length)}
                </div>
              ) : null}
              {current.item.details.map((detail, d) => (
                <div className="tab-outline__detail tab-outline__detail--boxed" key={d}>
                  <h5>
                    {detail.title} <Badge item={detail} />
                  </h5>
                  <EntryText entry={detail} source={source} />
                </div>
              ))}
            </>
          ) : (
            <>
              <h4 id={`${baseId}-title-${selected}`}>{current.group.title}</h4>
              {current.group.markdown || current.group.change ? (
                <div className="tab-outline__group-text">
                  <EntryText entry={current.group} source={source} />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
