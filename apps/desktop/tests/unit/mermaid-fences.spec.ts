import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { createElement } from "react";
import { remarkMermaidFences } from "../../src/features/conversation/mermaid-fences";

// react-markdown and remark-gfm are ESM-only; the desktop Playwright harness uses CommonJS.
const jiti = createJiti(__filename);
let ReactMarkdown: typeof import("react-markdown").default;
let remarkGfm: typeof import("remark-gfm").default;
let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
test.beforeAll(async () => {
  ReactMarkdown = (await jiti.import<typeof import("react-markdown")>("react-markdown")).default;
  remarkGfm = (await jiti.import<typeof import("remark-gfm")>("remark-gfm")).default;
  ({ renderToStaticMarkup } =
    await jiti.import<typeof import("react-dom/server")>("react-dom/server"));
});

function fenceStates(text: string): string {
  const html = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins: [remarkGfm, remarkMermaidFences] }, text),
  );
  return [...html.matchAll(/data-mermaid="(open|closed)"/g)].map((match) => match[1]).join(",");
}

const lines = ["```mermaid", "flowchart TD", "A-->B", "```"];

const cases: ReadonlyArray<readonly [string, string]> = [
  [lines.join("\n"), "closed"],
  [lines.join("\r\n"), "closed"],
  [lines.join("\r"), "closed"],
  ["> ```mermaid\n> flowchart TD\n> A-->B\n> ```", "closed"],
  ["> ```mermaid\n> flowchart TD\n> A-->B\n> > ```", "open"],
  ["> > ```mermaid\n> > flowchart TD\n> > A-->B\n>\t> ```", "closed"],
  ["- outer\n  - inner\n\n    ```mermaid\n    flowchart TD\n    A-->B\n    ```", "closed"],
  ["```mermaid\nflowchart TD\nA-->B\n    ```", "open"],
  ["- outer\n  - item\n\n    ```mermaid\n    flowchart TD\n    A-->B\n\t```", "closed"],
  ["~~~mermaid\nflowchart TD\nA-->B\n~~~~", "closed"],
  ["~~~~mermaid\nflowchart TD\nA-->B\n~~~", "open"],
  ["````mermaid\nflowchart TD\nA-->B\n```", "open"],
  ["```mermaid\nflowchart TD\nA-->", "open"],
  ["```mermaid\n```", "closed"],
  ["```mermaid\nA\n```\n\n```mermaid\nB", "closed,open"],
  ["> ```mermaid\n> A-->B\n\nafter", "open"],
];

test("mermaid fences are closed exactly when the markdown parser closes them", () => {
  const failures = cases
    .map(([text, expected]) => ({ text, expected, actual: fenceStates(text) }))
    .filter((entry) => entry.actual !== entry.expected);
  expect(failures).toEqual([]);
});
