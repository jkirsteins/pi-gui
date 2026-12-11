import type { Code, Root, RootContent } from "mdast";
import type { CompileContext, Extension } from "mdast-util-from-markdown";
import type { Processor } from "unified";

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
