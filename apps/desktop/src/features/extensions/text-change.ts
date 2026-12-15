import { diffArrays } from "diff";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export interface Atom {
  readonly text: string;
  /** Whitespace came before it in the source. */
  readonly space: boolean;
  readonly strong?: true;
  readonly emphasis?: true;
  readonly strike?: true;
  readonly code?: true;
  /** A task list checkbox. Its text is empty. */
  readonly task?: "open" | "done";
}

export interface Part {
  readonly op: "same" | "removed" | "added";
  readonly atoms: readonly Atom[];
}

export interface Shape {
  readonly indent: number;
  readonly list?: "bullet" | number;
  readonly heading?: number;
  readonly quote?: true;
}

export type TextChangeRow =
  | {
      readonly kind: "same" | "removed" | "added" | "changed";
      readonly shape: Shape;
      readonly parts: readonly Part[];
    }
  | { readonly kind: "same" | "removed" | "added"; readonly block: string }
  | { readonly kind: "folded"; readonly text: string };

interface LineUnit {
  readonly type: "line";
  readonly shape: Shape;
  readonly atoms: readonly Atom[];
  readonly lines: number;
}
interface BlockUnit {
  readonly type: "block";
  readonly source: string;
  readonly lines: number;
}
type Unit = LineUnit | BlockUnit;

// Minimal structural view of the mdast nodes this module reads.
interface Node {
  type: string;
  value?: string;
  depth?: number;
  start?: number | null;
  ordered?: boolean | null;
  checked?: boolean | null;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

const processor = unified().use(remarkParse).use(remarkGfm);

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function splitUnits(text: string): Unit[] {
  const lines = text.split(/\r?\n/);
  const units: Unit[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) {
      const fence = open[1]!;
      const end = lines.findIndex(
        (candidate, at) =>
          at > i && new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}\\s*$`).test(candidate),
      );
      const last = end === -1 ? lines.length - 1 : end;
      const block = lines.slice(i, last + 1);
      units.push({ type: "block", source: block.join("\n"), lines: block.length });
      i = last;
      continue;
    }
    if (line.trim().startsWith("|")) {
      let last = i;
      while (last + 1 < lines.length && lines[last + 1]!.trim().startsWith("|")) last++;
      const block = lines.slice(i, last + 1);
      units.push({ type: "block", source: block.join("\n"), lines: block.length });
      i = last;
      continue;
    }
    units.push(lineUnit(line));
  }
  return units;
}

function lineUnit(line: string): Unit {
  const lead = /^[ \t]*/.exec(line)![0];
  const spaces = [...lead].reduce((sum, ch) => sum + (ch === "\t" ? 2 : 1), 0);
  const text = line.slice(lead.length);
  const block: BlockUnit = { type: "block", source: line, lines: 1 };
  const first = (processor.parse(text) as Node).children?.[0];
  if (!first) return block;
  let phrasing: Node[] | undefined;
  let shape: Shape = { indent: Math.floor(spaces / 2) };
  let prefix: Atom[] = [];
  if (first.type === "list") {
    const item = first.children?.[0];
    const paragraph = item?.children?.find((child) => child.type === "paragraph");
    phrasing = paragraph?.children;
    shape = { ...shape, list: first.ordered ? (first.start ?? 1) : "bullet" };
    if (item?.checked !== null && item?.checked !== undefined)
      prefix = [{ text: "", space: false, task: item.checked ? "done" : "open" }];
  } else if (first.type === "heading") {
    phrasing = first.children;
    shape = { ...shape, heading: first.depth ?? 1 };
  } else if (first.type === "blockquote") {
    phrasing = first.children?.find((child) => child.type === "paragraph")?.children;
    shape = { ...shape, quote: true };
  } else if (first.type === "paragraph") {
    phrasing = first.children;
  }
  if (!phrasing) return block;
  const label = atomsOf(phrasing, text);
  if (prefix.length && label.length) label[0] = { ...label[0]!, space: true };
  const atoms = [...prefix, ...label];
  if (!atoms.length) return block;
  return { type: "line", shape, atoms, lines: 1 };
}

type Marks = Pick<Atom, "strong" | "emphasis" | "strike" | "code">;

function atomsOf(nodes: Node[], source: string): Atom[] {
  const atoms: Atom[] = [];
  let space = false;
  const push = (text: string, marks: Marks) => {
    atoms.push({ text, space, ...marks });
    space = false;
  };
  const walk = (list: Node[], marks: Marks) => {
    for (const node of list) {
      switch (node.type) {
        case "text":
          for (const match of (node.value ?? "").matchAll(/(\s*)(\S+)|(\s+)$/g)) {
            if (match[3] !== undefined || match[1]) space = true;
            if (match[2]) push(match[2], marks);
          }
          break;
        case "strong":
          walk(node.children ?? [], { ...marks, strong: true });
          break;
        case "emphasis":
          walk(node.children ?? [], { ...marks, emphasis: true });
          break;
        case "delete":
          walk(node.children ?? [], { ...marks, strike: true });
          break;
        case "link":
          walk(node.children ?? [], marks);
          break;
        case "inlineCode":
          push(node.value ?? "", { ...marks, code: true });
          break;
        case "break":
          space = true;
          break;
        default: {
          const from = node.position?.start.offset;
          const to = node.position?.end.offset;
          if (from !== undefined && to !== undefined) push(source.slice(from, to), marks);
        }
      }
    }
  };
  walk(nodes, {});
  return atoms;
}

const equalAtoms = (a: Atom, b: Atom) =>
  a.text === b.text &&
  a.task === b.task &&
  a.strong === b.strong &&
  a.emphasis === b.emphasis &&
  a.strike === b.strike &&
  a.code === b.code;

const equalShape = (a: Shape, b: Shape) =>
  a.indent === b.indent && a.list === b.list && a.heading === b.heading && a.quote === b.quote;

function equalUnits(a: Unit, b: Unit): boolean {
  if (a.type === "block" || b.type === "block")
    return a.type === b.type && squash((a as BlockUnit).source) === squash((b as BlockUnit).source);
  return (
    equalShape(a.shape, b.shape) &&
    a.atoms.length === b.atoms.length &&
    a.atoms.every((atom, at) => equalAtoms(atom, b.atoms[at]!))
  );
}

function atomParts(a: readonly Atom[], b: readonly Atom[]): Part[] {
  return diffArrays([...a], [...b], { comparator: equalAtoms }).map((part) => ({
    op: part.added ? "added" : part.removed ? "removed" : "same",
    atoms: part.value,
  }));
}

function similar(a: Unit, b: Unit): boolean {
  if (a.type !== "line" || b.type !== "line") return false;
  const common = atomParts(a.atoms, b.atoms)
    .filter((part) => part.op === "same")
    .reduce((sum, part) => sum + part.atoms.length, 0);
  return common * 2 >= Math.max(a.atoms.length, b.atoms.length);
}

interface Counted {
  readonly row: Exclude<TextChangeRow, { kind: "folded" }>;
  readonly lines: number;
}

function rowOf(kind: "same" | "removed" | "added", unit: Unit): Counted {
  if (unit.type === "block") return { row: { kind, block: unit.source }, lines: unit.lines };
  return {
    row: { kind, shape: unit.shape, parts: [{ op: kind, atoms: unit.atoms }] },
    lines: unit.lines,
  };
}

function stretchRows(removed: Unit[], added: Unit[]): Counted[] {
  const out: Counted[] = [];
  let i = 0;
  let j = 0;
  for (const part of diffArrays(removed, added, { comparator: similar })) {
    if (part.removed) {
      for (const unit of part.value) out.push(rowOf("removed", unit));
      i += part.count ?? part.value.length;
    } else if (part.added) {
      for (const unit of part.value) out.push(rowOf("added", unit));
      j += part.count ?? part.value.length;
    } else {
      for (let k = 0; k < part.value.length; k++) {
        const old = removed[i + k] as LineUnit;
        const now = added[j + k] as LineUnit;
        out.push({
          row: {
            kind: "changed",
            shape: now.shape,
            parts: atomParts(old.atoms, now.atoms),
          },
          lines: 1,
        });
      }
      i += part.value.length;
      j += part.value.length;
    }
  }
  return out;
}

const REACH = 3;

export function textChangeRows(before: string, after: string): TextChangeRow[] {
  const rows: Counted[] = [];
  const oldUnits = splitUnits(before);
  let removed: Unit[] = [];
  let added: Unit[] = [];
  const flush = () => {
    rows.push(...stretchRows(removed, added));
    removed = [];
    added = [];
  };
  for (const part of diffArrays(oldUnits, splitUnits(after), { comparator: equalUnits })) {
    if (part.removed) removed.push(...part.value);
    else if (part.added) added.push(...part.value);
    else {
      flush();
      for (const unit of part.value) rows.push(rowOf("same", unit));
    }
  }
  flush();

  const near = rows.map((entry, at) =>
    rows.slice(Math.max(0, at - REACH), at + REACH + 1).some((other) => other.row.kind !== "same"),
  );
  const out: TextChangeRow[] = [];
  let count = 0;
  const fold = () => {
    if (count)
      out.push({
        kind: "folded",
        text: count === 1 ? "1 unchanged line" : `${count} unchanged lines`,
      });
    count = 0;
  };
  rows.forEach((entry, at) => {
    if (near[at]) {
      fold();
      out.push(entry.row);
    } else count += entry.lines;
  });
  fold();
  return out;
}
