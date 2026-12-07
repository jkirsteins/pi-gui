import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

/**
 * Task text comes from repository files, so it is untrusted. Raw HTML is not parsed (react-markdown's
 * default), and images are never loaded: an image would fetch its URL as soon as a task is opened,
 * telling the image host who looked at it. The alt text (or the URL) is shown instead.
 */
const COMPONENTS: Components = {
  img: ({ alt, src }) => (
    <span className="backlog-markdown__image" title={typeof src === "string" ? src : undefined}>
      [{alt || (typeof src === "string" ? src : "image")}]
    </span>
  ),
  a: ({ href, children }) => (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  ),
};

export const BacklogMarkdown = memo(function BacklogMarkdown({ text }: { readonly text: string }) {
  return (
    <div className="message__content backlog-markdown">
      <ReactMarkdown components={COMPONENTS} remarkPlugins={REMARK_PLUGINS}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
