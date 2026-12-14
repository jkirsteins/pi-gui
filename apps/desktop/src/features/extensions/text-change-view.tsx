import { Fragment, useMemo, type ReactNode } from "react";
import type { HostUiTextChange } from "@pi-gui/session-driver";
import { MessageMarkdown } from "../conversation/message-markdown";
import { textChangeRows, type Atom, type Part, type TextChangeRow } from "./text-change";

const sameMarks = (a: Atom, b: Atom) =>
  a.strong === b.strong && a.emphasis === b.emphasis && a.strike === b.strike;

function PartView({ part, first }: { readonly part: Part; readonly first: boolean }) {
  const runs: Atom[][] = [];
  for (const atom of part.atoms) {
    const run = runs[runs.length - 1];
    if (run && sameMarks(run[0]!, atom)) run.push(atom);
    else runs.push([atom]);
  }
  let seen = 0;
  const content = runs.map((run, at) => {
    let node: ReactNode = run.map((atom) => {
      const lead = atom.space && !(first && seen === 0) ? " " : "";
      seen++;
      return (
        <Fragment key={seen}>
          {lead}
          {atom.task ? (
            <input
              aria-label={atom.task === "done" ? "Done" : "Open"}
              checked={atom.task === "done"}
              disabled
              readOnly
              type="checkbox"
            />
          ) : atom.code ? (
            <code>{atom.text}</code>
          ) : (
            atom.text
          )}
        </Fragment>
      );
    });
    const marks = run[0]!;
    if (marks.strike) node = <s>{node}</s>;
    if (marks.emphasis) node = <em>{node}</em>;
    if (marks.strong) node = <strong>{node}</strong>;
    return <Fragment key={at}>{node}</Fragment>;
  });
  if (part.op === "removed") return <del>{content}</del>;
  if (part.op === "added") return <ins>{content}</ins>;
  return <>{content}</>;
}

function RowView({ row }: { readonly row: TextChangeRow }) {
  if (row.kind === "folded")
    return (
      <div className="text-change__row text-change__row--folded" data-row="folded">
        {row.text}
      </div>
    );
  if ("block" in row) {
    const content = <MessageMarkdown text={row.block} />;
    return (
      <div className={`text-change__row text-change__row--${row.kind}`} data-row={row.kind}>
        {row.kind === "removed" ? (
          <del className="text-change__block">{content}</del>
        ) : row.kind === "added" ? (
          <ins className="text-change__block">{content}</ins>
        ) : (
          content
        )}
      </div>
    );
  }
  const { shape } = row;
  const classes = [
    "text-change__row",
    `text-change__row--${row.kind}`,
    shape.heading ? "text-change__row--heading" : "",
    shape.list !== undefined ? "text-change__row--list" : "",
    shape.quote ? "text-change__row--quote" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classes}
      data-ordered={typeof shape.list === "number" ? "" : undefined}
      data-row={row.kind}
      style={shape.indent ? { paddingLeft: shape.indent * 16 } : undefined}
    >
      {typeof shape.list === "number" ? `${shape.list}. ` : null}
      {row.parts.map((part, at) => (
        <PartView first={at === 0} key={at} part={part} />
      ))}
    </div>
  );
}

export function TextChangeView({ change }: { readonly change: HostUiTextChange }) {
  const rows = useMemo(() => textChangeRows(change.before, change.after), [change]);
  return (
    <div className="text-change">
      {change.note ? <p className="text-change__note">{change.note}</p> : null}
      {rows.map((row, at) => (
        <RowView key={at} row={row} />
      ))}
    </div>
  );
}
