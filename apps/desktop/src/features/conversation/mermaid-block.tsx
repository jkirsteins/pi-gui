import { memo, useEffect, useId, useState } from "react";
import { mermaidErrorSummary } from "../../../contracts/mermaid-blocks";
import { useTranslation } from "../../i18n";
import { useActiveTheme } from "../../ui/active-theme";

type MermaidApi = typeof import("mermaid").default;

const NO_MAX_WIDTH = Object.fromEntries(
  [
    "flowchart",
    "sequence",
    "state",
    "class",
    "er",
    "gantt",
    "journey",
    "pie",
    "mindmap",
    "gitGraph",
    "timeline",
    "requirement",
    "c4",
    "quadrantChart",
    "xyChart",
    "sankey",
    "block",
    "packet",
    "architecture",
  ].map((diagram) => [diagram, { useMaxWidth: false }]),
);

// Config keys a diagram's frontmatter or %%{init}%% may not set: mermaid 12.4.1's own
// defaults, plus the theme, the size and the sanitizer, which the app owns.
const SECURE_KEYS = [
  "secure",
  "securityLevel",
  "startOnLoad",
  "maxTextSize",
  "suppressErrorRendering",
  "maxEdges",
  "theme",
  "themeVariables",
  "themeCSS",
  "darkMode",
  "useMaxWidth",
  "dompurifyConfig",
];

let mermaidPromise: Promise<MermaidApi> | null = null;
let renderCounter = 0;

function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import("mermaid").then((module) => module.default);
  return mermaidPromise;
}

type RenderState =
  | { readonly status: "pending" }
  | { readonly status: "diagram"; readonly svg: string }
  | { readonly status: "error"; readonly message: string };

function MermaidError({ message }: { readonly message: string }) {
  const { t } = useTranslation();
  const [first = "", ...where] = message.split("\n");
  return (
    <div className="message__mermaid-error" role="status">
      <p>{t("conversation.mermaid.renderError", { message: first })}</p>
      {where.length > 0 ? (
        <pre className="message__mermaid-error-where">{where.join("\n")}</pre>
      ) : null}
    </div>
  );
}

export const MermaidBlock = memo(function MermaidBlock({ source }: { readonly source: string }) {
  const { t } = useTranslation();
  const theme = useActiveTheme().variant === "dark" ? "dark" : "default";
  const idBase = `mermaid-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const [state, setState] = useState<RenderState>({ status: "pending" });
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const mermaid = await loadMermaid();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          secure: SECURE_KEYS,
          dompurifyConfig: { FORBID_TAGS: ["style", "img"] },
          theme,
          ...NO_MAX_WIDTH,
        });
        await mermaid.parse(source);
        if (cancelled) return;
        const renderId = `${idBase}-${renderCounter++}`;
        try {
          const { svg } = await mermaid.render(renderId, source);
          if (!cancelled) setState({ status: "diagram", svg });
        } finally {
          // A render that fails after a successful parse leaves this element in the body.
          document.getElementById(`d${renderId}`)?.remove();
        }
      } catch (error) {
        if (!cancelled)
          setState({
            status: "error",
            message: mermaidErrorSummary(error instanceof Error ? error.message : String(error)),
          });
      }
    };
    run().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [source, theme, idBase]);

  const sourceShown = showSource || state.status !== "diagram";
  return (
    <div
      className="message__mermaid"
      data-state={state.status}
      data-testid="mermaid-block"
      data-theme={theme}
    >
      {state.status === "diagram" ? (
        <div className="message__mermaid-toolbar">
          <button
            aria-pressed={showSource}
            type="button"
            onClick={() => setShowSource((current) => !current)}
          >
            {t(showSource ? "conversation.mermaid.showDiagram" : "conversation.mermaid.showSource")}
          </button>
        </div>
      ) : null}
      {sourceShown ? (
        <pre>
          <code className="language-mermaid">{source}</code>
        </pre>
      ) : null}
      {state.status === "error" ? <MermaidError message={state.message} /> : null}
      {state.status === "diagram" && !showSource ? (
        <div className="message__mermaid-diagram" dangerouslySetInnerHTML={{ __html: state.svg }} />
      ) : null}
    </div>
  );
});
