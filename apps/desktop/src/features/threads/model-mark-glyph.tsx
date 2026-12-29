import { CLAUDE_LOGO_PATH, OPENAI_LOGO_PATH } from "./model-mark-logos";
import { MODEL_MARK_LABEL, type ModelMark } from "./model-mark";

export function ModelMarkGlyph({ mark }: { mark: ModelMark }) {
  if (mark === "claude") {
    return (
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path d={CLAUDE_LOGO_PATH} fill="#D97757" />
      </svg>
    );
  }
  if (mark === "openai") {
    return (
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path d={OPENAI_LOGO_PATH} fill="currentColor" fillRule="evenodd" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="2.5 2.5 15 15"
      width="12"
      height="12"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
    >
      <path
        d="M10 3.3 15.8 6.4v7.2L10 16.7 4.2 13.6V6.4L10 3.3Z"
        strokeLinejoin="round"
        strokeWidth="1.4"
      />
      <path d="M4.5 6.65 10 9.7l5.5-3.05M10 9.8v6.5" strokeWidth="1.2" />
    </svg>
  );
}

export function ModelMarkBadge({ mark, className }: { mark: ModelMark; className: string }) {
  return (
    <span
      role="img"
      data-model-mark={mark}
      aria-label={MODEL_MARK_LABEL[mark]}
      className={className}
    >
      <ModelMarkGlyph mark={mark} />
    </span>
  );
}
