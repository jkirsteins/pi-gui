import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import {
  closedMermaidBlocks,
  openBlockAtEnd,
  mermaidErrorSummary,
} from "../../contracts/mermaid-blocks";

export interface MermaidProblem {
  readonly block: number;
  readonly line: number;
  readonly error: string;
}

const DOMPURIFY_STUB =
  "data:text/javascript,export default {addHook(){},removeHook(){},removeHooks(){},sanitize:(s)=>String(s)}";

// Mermaid's parser needs DOMPurify, which needs a DOM. The stub exists only in this worker's module graph.
const WORKER_CODE = `
const { workerData, parentPort } = require("node:worker_threads");
const { registerHooks } = require("node:module");
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "dompurify") return { url: ${JSON.stringify(DOMPURIFY_STUB)}, shortCircuit: true };
    return next(specifier, context);
  },
});
(async () => {
  const mermaid = (await import(workerData.mermaidUrl)).default;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  const results = [];
  for (const source of workerData.sources) {
    try {
      await mermaid.parse(source);
      results.push(null);
    } catch (error) {
      results.push(String(error && error.message !== undefined ? error.message : error));
    }
  }
  parentPort.postMessage(results);
})().catch((error) => {
  throw error;
});
`;

function parseInWorker(sources: readonly string[]): Promise<readonly (string | null)[]> {
  const mermaidUrl = pathToFileURL(createRequire(__filename).resolve("mermaid")).href;
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_CODE, { eval: true, workerData: { mermaidUrl, sources } });
    let settled = false;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      action();
      worker.terminate().catch(() => undefined);
    };
    worker.once("message", (results: (string | null)[]) => finish(() => resolve(results)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) =>
      finish(() => reject(new Error(`Mermaid check worker exited with code ${code}.`))),
    );
  });
}

export async function checkMermaidMarkdown(
  markdown: string,
): Promise<{ readonly blocks: number; readonly problems: readonly MermaidProblem[] }> {
  const blocks = closedMermaidBlocks(markdown);
  if (blocks.length === 0) return { blocks: 0, problems: [] };
  const results = await parseInWorker(blocks.map((block) => block.source));
  const problems: MermaidProblem[] = [];
  results.forEach((message, index) => {
    if (message === null) return;
    problems.push({
      block: index + 1,
      line: blocks[index]!.line,
      error: mermaidErrorSummary(message),
    });
  });
  return { blocks: blocks.length, problems };
}

export function mermaidProblemsText(problems: readonly MermaidProblem[]): string {
  const sections = problems.map(
    (problem) =>
      `Mermaid block ${problem.block} (its fence starts on line ${problem.line}) does not parse:\n${problem.error}`,
  );
  return `${sections.join("\n\n")}\n\nLine numbers in an error count from the first line inside the fence.`;
}

/** Checks a card field as the card shows it: trimmed, with line numbers of the field as sent, and no block left open at its end. */
export async function checkCardMarkdown(markdown: string): Promise<string | undefined> {
  const shown = markdown.trim();
  const leading = markdown.slice(0, markdown.length - markdown.trimStart().length);
  const offset = leading.split("\n").length - 1;
  const parts: string[] = [];
  const open = openBlockAtEnd(shown);
  if (open !== undefined) {
    const line = open.line + offset;
    parts.push(
      open.codeFence
        ? `The code fence that starts on line ${line} is not closed. Close every code fence: the card shows more text after this one.`
        : `The block that starts on line ${line} is not closed (for example an HTML comment or a <pre> block). Close it: the card shows more text after this one.`,
    );
  }
  const { problems } = await checkMermaidMarkdown(shown);
  if (problems.length > 0) {
    parts.push(
      mermaidProblemsText(problems.map((problem) => ({ ...problem, line: problem.line + offset }))),
    );
  }
  return parts.length > 0 ? parts.join("\n\n") : undefined;
}
