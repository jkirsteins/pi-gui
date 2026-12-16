import { createContext, memo, useCallback, useContext, useMemo, useRef, useState } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import type { Element } from "hast";
import remarkGfm from "remark-gfm";
import { MermaidBlock } from "./mermaid-block";
import { remarkMermaidFences } from "../../../contracts/mermaid-blocks";
import {
  localImageDisplaySource,
  localImageName,
  localImageSource,
  localImageUrl,
} from "../../../contracts/local-images";
import { ImageViewer, type ViewerImage } from "./image-attachment-thumb";
import {
  remarkWorkspaceFileLines,
  workspaceFileLineFromAnchorProps,
  type WorkspaceFileLine,
} from "./workspace-file-line";

const REMARK_PLUGINS = [remarkGfm, remarkMermaidFences];

const OpenImageContext = createContext<(button: HTMLElement) => void>(() => {});

function markdownUrlTransform(url: string, key: string, node: Element): string {
  return key === "src" && node.tagName === "img" ? url : defaultUrlTransform(url);
}

function MarkdownImage({ src, alt }: { readonly src: string; readonly alt: string }) {
  const openImage = useContext(OpenImageContext);
  const [failed, setFailed] = useState(false);
  const source = localImageSource(src);
  if (source === null || failed) {
    return (
      <span className="message__image-missing" data-testid="inline-image-missing">
        {alt} <code>{source === null ? src : localImageDisplaySource(source)}</code>
      </span>
    );
  }
  const url = localImageUrl(source);
  const name = localImageName(source);
  return (
    <button
      aria-label={`View ${name}`}
      className="message__image"
      data-image-name={name}
      data-image-src={url}
      data-testid="inline-image"
      type="button"
      onClick={(event) => openImage(event.currentTarget)}
    >
      <img alt={alt} src={url} onError={() => setFailed(true)} />
    </button>
  );
}

function markdownComponents(
  onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void,
): Components {
  return {
    code: ({ className, children }) => {
      const code = String(children).replace(/\n$/, "");
      return <code className={className}>{code}</code>;
    },
    pre: ({ node, children }) => {
      const code = node?.children[0];
      if (code?.type === "element" && code.properties?.dataMermaid === "closed") {
        const text = code.children
          .map((child) => (child.type === "text" ? child.value : ""))
          .join("");
        return <MermaidBlock source={text.replace(/\n$/, "")} />;
      }
      return <pre>{children}</pre>;
    },
    a: ({ href, children, ...props }) => {
      const file = onOpenWorkspaceFileLine ? workspaceFileLineFromAnchorProps(props) : null;
      if (file && onOpenWorkspaceFileLine) {
        return (
          <button
            className="message__file-link"
            data-end-line={file.endLine}
            data-line={file.line}
            data-path={file.path}
            data-testid="workspace-file-link"
            type="button"
            onClick={() => onOpenWorkspaceFileLine(file)}
          >
            {children}
          </button>
        );
      }
      return (
        <a href={href} rel="noreferrer" target="_blank">
          {children}
        </a>
      );
    },
    img: ({ src, alt }) => (
      <MarkdownImage alt={alt ?? ""} src={typeof src === "string" ? src : ""} />
    ),
    table: ({ children }) => (
      <div className="message__table-scroll">
        <table>{children}</table>
      </div>
    ),
  };
}

const PLAIN_MARKDOWN_COMPONENTS = markdownComponents();

// Memoized: remark parsing is the dominant render cost on long threads, and the
// timeline re-renders on every streaming tick. `text` is a string, so shallow
// comparison skips the re-parse for every message except the one still growing.
export const MessageMarkdown = memo(function MessageMarkdown({
  text,
  workspacePath,
  onOpenWorkspaceFileLine,
  annotationRoot = false,
}: {
  readonly text: string;
  /** Marks this text as what transcript annotations anchor to. */
  readonly annotationRoot?: boolean;
  readonly workspacePath?: string;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
}) {
  const components = useMemo(
    () =>
      onOpenWorkspaceFileLine
        ? markdownComponents(onOpenWorkspaceFileLine)
        : PLAIN_MARKDOWN_COMPONENTS,
    [onOpenWorkspaceFileLine],
  );
  const remarkPlugins = useMemo(
    () =>
      onOpenWorkspaceFileLine
        ? [remarkGfm, remarkMermaidFences, remarkWorkspaceFileLines(workspacePath ?? null)]
        : REMARK_PLUGINS,
    [onOpenWorkspaceFileLine, workspacePath],
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [viewer, setViewer] = useState<{
    readonly images: readonly ViewerImage[];
    readonly startIndex: number;
  } | null>(null);
  const openImage = useCallback((button: HTMLElement) => {
    // Only loaded images join the group: one still loading may yet fail and become a fallback.
    const buttons = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>("[data-testid=inline-image]") ?? [],
    ).filter((element) => {
      const image = element.querySelector("img");
      return element === button || (image !== null && image.complete && image.naturalWidth > 0);
    });
    openerRef.current = button;
    setViewer({
      images: buttons.map((element) => ({
        src: element.dataset.imageSrc ?? "",
        name: element.dataset.imageName ?? "",
      })),
      startIndex: Math.max(0, buttons.indexOf(button)),
    });
  }, []);
  return (
    <div
      className="message__content"
      data-annotation-root={annotationRoot ? "" : undefined}
      ref={rootRef}
    >
      <OpenImageContext.Provider value={openImage}>
        <ReactMarkdown
          components={components}
          remarkPlugins={remarkPlugins}
          urlTransform={markdownUrlTransform}
        >
          {text}
        </ReactMarkdown>
      </OpenImageContext.Provider>
      {viewer ? (
        <ImageViewer
          images={viewer.images}
          startIndex={viewer.startIndex}
          onClose={() => {
            setViewer(null);
            openerRef.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
});
