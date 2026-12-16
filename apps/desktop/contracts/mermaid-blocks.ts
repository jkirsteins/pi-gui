import type {} from "mdast-util-to-hast";
import type { Code, Root, RootContent } from "mdast";
import type { CompileContext, Extension } from "mdast-util-from-markdown";
import remarkGfmImport from "remark-gfm";
import remarkParseImport from "remark-parse";
import { unified, type Processor } from "unified";

/*
 * Marks each mermaid fence closed or open, so a streaming message renders a diagram
 * only once its closing fence arrived. The parser decides what closes a fence: a
 * `codeFencedFenceSequence` exit with `flowCodeInside` set is a closing fence that
 * micromark accepted under its own container, indent, tab and newline rules.
 */
export function remarkMermaidFences(this: Processor): (tree: Root) => void {
  const closed = new WeakSet<Code>();
  const extension: Extension = {
    exit: {
      codeFencedFenceSequence(this: CompileContext) {
        if (this.data.flowCodeInside !== true) return;
        for (let index = this.stack.length - 1; index >= 0; index -= 1) {
          const node = this.stack[index];
          if (node?.type === "code") {
            closed.add(node);
            return;
          }
        }
      },
    },
  };
  // remark-parse reads this list, as remark-gfm registers its extensions.
  const data = this.data() as { fromMarkdownExtensions?: Extension[] };
  (data.fromMarkdownExtensions ??= []).push(extension);

  return (tree) => {
    const visit = (node: Root | RootContent): void => {
      if (node.type === "code" && node.lang === "mermaid") {
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            dataMermaid: closed.has(node) ? "closed" : "open",
          },
        };
      }
      if ("children" in node) node.children.forEach(visit);
    };
    visit(tree);
  };
}

// The runtime bundle is CommonJS and require()s these ESM packages, so a default import can arrive as the module namespace.
const defaultExport = <T>(imported: T): T => (imported as { default?: T }).default ?? imported;
const remarkGfm = defaultExport(remarkGfmImport);
const remarkParse = defaultExport(remarkParseImport);

export interface MermaidBlock {
  readonly source: string;
  readonly line: number;
}

export function closedMermaidBlocks(markdown: string): MermaidBlock[] {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMermaidFences);
  const tree = processor.runSync(processor.parse(markdown)) as Root;
  const blocks: MermaidBlock[] = [];
  const visit = (node: Root | RootContent): void => {
    if (
      node.type === "code" &&
      node.lang === "mermaid" &&
      (node.data?.hProperties as { dataMermaid?: string } | undefined)?.dataMermaid === "closed"
    ) {
      blocks.push({ source: node.value, line: node.position?.start.line ?? 1 });
    }
    if ("children" in node) node.children.forEach(visit);
  };
  visit(tree);
  return blocks;
}

export function mermaidErrorSummary(message: string): string {
  const lines = message.split("\n").map((line) => line.trimEnd());
  const first = lines[0]?.trim() ?? "";
  if (!first) return "Unknown error";
  if (lines.length >= 3 && /^-*\^$/.test(lines[2] ?? "")) return lines.slice(0, 3).join("\n");
  return first;
}
