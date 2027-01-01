import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { specOutline, type BadgeTone, type DesignOutline, type DesignTab } from "./ask.ts";
import type { GateFile } from "./gate-agent.ts";
import { changeDir } from "./gates.ts";
import { checksSection, reviewBar, specFiles } from "./spec.ts";
import { taskDir } from "./state.ts";

type Kind = "Added" | "Removed" | "Changed";

interface Change {
  kind: Kind;
  title: string;
  oldText?: string;
  newText?: string;
  note?: string;
  scenarios: Change[];
}

type Compared = {
  title: string;
  text?: { before: string; after: string };
  items: Change[];
}[];
type Item = DesignOutline["groups"][number]["items"][number];
type Detail = Item["details"][number];

const TONES: Record<Kind, BadgeTone> = { Added: "added", Removed: "removed", Changed: "changed" };
const NOTHING = "No requirement or scenario changed since you approved it.";

export function approvedCopyDir(root: string, change: string): string {
  return join(taskDir(root), "approved", change);
}

/** The contract files of the change by path under the change folder: each spec, the review bar as design.md and the scenario checks as tasks.md. */
export function readContractTexts(root: string, change: string): Map<string, string> {
  const dir = changeDir(root, change);
  const specsDir = join(dir, "specs");
  const texts = new Map<string, string>(
    specFiles(specsDir)
      .sort()
      .map((path) => [join("specs", relative(specsDir, path)), readFileSync(path, "utf8")]),
  );
  const bar = reviewBar(dir);
  if (bar !== undefined) texts.set("design.md", `## Review bar\n\n${bar}\n`);
  const checks = checksSection(dir);
  if (checks !== undefined) texts.set("tasks.md", `## Scenario checks\n\n${checks}\n`);
  return texts;
}

/** Writes the texts beside the old copy and swaps them in only when every write succeeded. */
export function saveApprovedCopy(
  root: string,
  change: string,
  texts: Map<string, string> = readContractTexts(root, change),
): void {
  const { next, target, prev } = copyFolders(root);
  rmSync(next, { recursive: true, force: true });
  for (const [key, text] of texts) {
    const path = join(next, change, key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  mkdirSync(join(next, change, "specs"), { recursive: true });
  // The old copy is only ever renamed here: a failed delete could leave half of it.
  rmSync(prev, { recursive: true, force: true });
  if (existsSync(target)) renameSync(target, prev);
  try {
    renameSync(next, target);
  } catch (error) {
    if (existsSync(prev)) renameSync(prev, target);
    throw error;
  }
}

/** Undoes the last saveApprovedCopy, when the approval it belonged to could not be recorded. */
export function restoreApprovedCopy(root: string): void {
  const { next, target, prev } = copyFolders(root);
  rmSync(next, { recursive: true, force: true });
  if (existsSync(target)) renameSync(target, next);
  if (existsSync(prev)) renameSync(prev, target);
}

function copyFolders(root: string) {
  return {
    next: join(taskDir(root), "approved-next"),
    target: join(taskDir(root), "approved"),
    prev: join(taskDir(root), "approved-prev"),
  };
}

/**
 * Copies every `.md` file of the change, its `.openspec.yaml` and the project's OpenSpec schemas,
 * read through any link, into a temp folder laid out like a checkout, so the design check, the card
 * and the saved copy all read one version of it.
 */
export function snapshotChange(root: string, change: string): string {
  const snapshot = mkdtempSync(join(tmpdir(), "pi-lifecycle-shown-"));
  const source = changeDir(root, change);
  const into = changeDir(snapshot, change);
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".md") || entry.name === ".openspec.yaml") {
        const out = join(into, relative(source, path));
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, readFileSync(path, "utf8"));
      }
    }
  };
  walk(source);
  mkdirSync(into, { recursive: true });
  // OpenSpec ignores `skip_specs` when it cannot find the schema that `.openspec.yaml` names.
  const schemas = join(root, "openspec/schemas");
  if (existsSync(schemas))
    cpSync(schemas, join(snapshot, "openspec/schemas"), { recursive: true, dereference: true });
  return snapshot;
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => squash(a) === squash(b);
const CHECK_LINE = /^- \*\*Check:\*\* /;
const checkLines = (text: string) => text.split("\n").filter((line) => CHECK_LINE.test(line));
/** Like same, but check lines must match exactly: whitespace inside a command can change its result. */
const sameText = (a: string, b: string) =>
  same(a, b) && checkLines(a).join("\n") === checkLines(b).join("\n");

/** The check line that scenarios held before checks moved to tasks.md. Main specs can still have it. */
const OLD_CHECK_LINE = /^\s*- \*\*Verified by:\*\* `.+`\s*$/;
const scenarioKey = (title: string, lines: string[]) =>
  squash([title, ...lines.filter((line) => !OLD_CHECK_LINE.test(line))].join("\n"));

/** The design check judges only these; a MODIFIED requirement also repeats its old scenarios. */
export function newScenariosFile(root: string, changeFolder: string): GateFile {
  const known = new Set(
    specOutline(join(root, "openspec")).groups.flatMap((group) =>
      group.items.flatMap((item) =>
        item.details.map((detail) => scenarioKey(detail.title, detail.markdown.split("\n"))),
      ),
    ),
  );
  const listed = specOutline(changeFolder).groups.flatMap((group) =>
    group.items
      .filter((item) => item.badge !== "Removed")
      .flatMap((item) =>
        item.details
          .filter((detail) => {
            const lines = detail.markdown.split("\n");
            // specOutline ends a scenario with the check from tasks.md; that line is not spec text.
            if (CHECK_LINE.test(lines[lines.length - 1]!)) lines.pop();
            return !known.has(scenarioKey(detail.title, lines));
          })
          .map(
            (detail) =>
              `- specs/${group.title}/spec.md, requirement "${item.title}", scenario "${detail.title}"`,
          ),
      ),
  );
  return {
    path: "new-scenarios.md",
    content: `The scenarios that are new or reworded in this change. Every other scenario is old text that the change carries along.\n\n${listed.join("\n") || "(none)"}`,
  };
}

function diffBlock(oldText: string, newText: string, indent = ""): string {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const longest = Math.max(
    2,
    ...[...`${oldText}\n${newText}`.matchAll(/`+/g)].map((run) => run[0].length),
  );
  const fence = "`".repeat(longest + 1);
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i]![j] = sameText(a[i]!, b[j]!)
        ? lcs[i + 1]![j + 1]! + 1
        : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const body: string[] = [];
  let i = 0;
  let j = 0;
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    body.push(...removed, ...added);
    removed = [];
    added = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && sameText(a[i]!, b[j]!)) {
      flush();
      body.push(` ${b[j]}`);
      i++;
      j++;
    } else if (j < b.length && (i === a.length || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      added.push(`+${b[j]}`);
      j++;
    } else {
      removed.push(`-${a[i]}`);
      i++;
    }
  }
  flush();
  return [`${fence}diff`, ...body, fence].map((line) => `${indent}${line}`).join("\n");
}

function byTitle<T extends { title: string }>(current: T[], approved: T[]) {
  const seen = new Set(current.map((x) => x.title));
  const gone = approved.filter((x) => !seen.has(x.title));
  const old = new Map(approved.map((x) => [x.title, x]));
  return { current: current.map((x) => [x, old.get(x.title)] as const), gone };
}

function sectionOf(item: Item): "ADDED" | "MODIFIED" | "REMOVED" {
  return item.badge === "Removed" ? "REMOVED" : item.badge === "Modified" ? "MODIFIED" : "ADDED";
}

function goneRequirement(req: Item): Change {
  if (sectionOf(req) === "REMOVED")
    return {
      kind: "Changed",
      title: req.title,
      note: "No longer under REMOVED: this change no longer deletes it.",
      scenarios: [],
    };
  return {
    kind: "Removed",
    title: req.title,
    oldText: req.markdown,
    scenarios: req.details.map(whole("Removed")),
  };
}

function compare(approvedDir: string, current: string): Compared {
  const before = specOutline(approvedDir).groups;
  const after = specOutline(current).groups;
  const groups = byTitle(after, before);
  const out: Compared = [];
  const emit = (title: string, items: Change[], before = "", after = "") => {
    const text = same(before, after) ? {} : { text: { before, after } };
    if (items.length || "text" in text) out.push({ title, ...text, items });
  };
  for (const [group, old] of groups.current) {
    const items = byTitle(group.items, old?.items ?? []);
    const found: Change[] = [];
    for (const [req, prior] of items.current) {
      if (!prior) {
        found.push(
          sectionOf(req) === "REMOVED"
            ? {
                kind: "Removed",
                title: req.title,
                newText: req.markdown,
                note: "New under REMOVED: this change now deletes it.",
                scenarios: req.details.map(whole("Removed")),
              }
            : {
                kind: "Added",
                title: req.title,
                newText: req.markdown,
                scenarios: req.details.map(whole("Added")),
              },
        );
        continue;
      }
      const scenarios = byTitle(req.details, prior.details);
      const changed: Change[] = [];
      for (const [scenario, was] of scenarios.current) {
        if (!was) changed.push(whole("Added")(scenario));
        else if (!sameText(was.markdown, scenario.markdown))
          changed.push({
            kind: "Changed",
            title: scenario.title,
            oldText: was.markdown,
            newText: scenario.markdown,
            scenarios: [],
          });
      }
      changed.push(...scenarios.gone.map(whole("Removed")));
      const textChanged = !same(prior.markdown, req.markdown);
      const moved = sectionOf(prior) !== sectionOf(req);
      if (textChanged || changed.length || moved)
        found.push({
          kind: "Changed",
          title: req.title,
          oldText: prior.markdown,
          newText: req.markdown,
          ...(moved ? { note: `Moved from ${sectionOf(prior)} to ${sectionOf(req)}.` } : {}),
          scenarios: changed,
        });
    }
    found.push(...items.gone.map(goneRequirement));
    emit(group.title, found, old?.markdown ?? "", group.markdown);
  }
  for (const group of groups.gone)
    emit(group.title, group.items.map(goneRequirement), group.markdown, "");
  return out;
}

function whole(kind: "Added" | "Removed") {
  return (d: { title: string; markdown: string }): Change => ({
    kind,
    title: d.title,
    ...(kind === "Added" ? { newText: d.markdown } : { oldText: d.markdown }),
    scenarios: [],
  });
}

function textDiff(c: Change): string {
  return diffBlock(c.oldText ?? "", c.newText ?? "");
}

function toGroups(compared: Compared): DesignOutline["groups"] {
  const detail = (s: Change): Detail => ({
    title: s.title,
    badge: s.kind,
    badgeTone: TONES[s.kind],
    markdown: s.kind === "Changed" ? textDiff(s) : (s.newText ?? s.oldText ?? ""),
    ...(s.kind === "Changed"
      ? { change: { before: s.oldText ?? "", after: s.newText ?? "" } }
      : {}),
  });
  const item = (r: Change): Item => {
    const differs = r.kind === "Changed" && !same(r.oldText ?? "", r.newText ?? "");
    const text =
      r.kind === "Changed" ? (differs ? textDiff(r) : "") : (r.newText ?? r.oldText ?? "");
    return {
      title: r.title,
      badge: r.kind,
      badgeTone: TONES[r.kind],
      markdown: r.note ? (text ? `${r.note}\n\n${text}` : r.note) : text,
      ...(differs
        ? {
            change: {
              ...(r.note ? { note: r.note } : {}),
              before: r.oldText ?? "",
              after: r.newText ?? "",
            },
          }
        : {}),
      details: r.scenarios.map(detail),
    };
  };
  return compared.map((g) => ({
    title: g.title,
    markdown: g.text ? diffBlock(g.text.before, g.text.after) : "",
    ...(g.text ? { change: { before: g.text.before, after: g.text.after } } : {}),
    items: g.items.map(item),
  }));
}

function toMarkdown(compared: Compared): string {
  if (!compared.length) return NOTHING;
  const parts: string[] = [];
  for (const group of compared) {
    parts.push(`**${group.title}**`);
    if (group.text) {
      parts.push("- Changed text outside requirements");
      parts.push(diffBlock(group.text.before, group.text.after, "  "));
    }
    for (const req of group.items) {
      parts.push(`- ${req.kind} requirement: ${req.title}`);
      if (req.note) parts.push(`  ${req.note}`);
      if (req.kind !== "Changed") continue;
      if (!same(req.oldText ?? "", req.newText ?? "")) {
        const block = diffBlock(req.oldText ?? "", req.newText ?? "", "  ");
        parts.push(block);
      }
      for (const scenario of req.scenarios) {
        parts.push(`  - ${scenario.kind} scenario: ${scenario.title}`);
        if (scenario.kind === "Changed")
          parts.push(diffBlock(scenario.oldText ?? "", scenario.newText ?? "", "    "));
      }
    }
  }
  return parts.join("\n\n");
}

export function specChanges(approvedDir: string, current: string): DesignOutline["groups"] {
  return toGroups(compare(approvedDir, current));
}

export function changesMarkdown(approvedDir: string, current: string): string {
  return toMarkdown(compare(approvedDir, current));
}

/** The reason and the changes since the user's last approval, or undefined when no copy exists. */
export function designChanges(
  root: string,
  change: string,
  reason: string | undefined,
  current: string = changeDir(root, change),
  summary = "",
): { message: string; tab: DesignTab } | undefined {
  const approved = approvedCopyDir(root, change);
  if (!existsSync(join(approved, "specs"))) return undefined;
  const compared = compare(approved, current);
  const before = reviewBar(approved) ?? "";
  const after = reviewBar(current) ?? "";
  const bar = same(before, after) ? undefined : diffBlock(before, after);
  const head = [
    ...(reason ? ["**Why it changes**", reason] : []),
    "**What changed since you approved it**",
    toMarkdown(compared),
    ...(bar ? ["**Review bar**", bar] : []),
  ].join("\n\n");
  const groups: DesignOutline["groups"] = [
    ...(reason ? [{ title: "Why it changes", markdown: reason, items: [] as Item[] }] : []),
    ...(compared.length
      ? toGroups(compared)
      : bar
        ? []
        : [{ title: "What changed", markdown: NOTHING, items: [] as Item[] }]),
    ...(bar
      ? [
          {
            title: "Review bar",
            markdown: bar,
            change: { before, after },
            items: [] as Item[],
          },
        ]
      : []),
  ];
  return {
    message: summary ? `${head}\n\n${summary}` : head,
    tab: {
      label: "Changes",
      markdown: head,
      outline: { detailNoun: { one: "scenario", other: "scenarios" }, groups },
    },
  };
}
