import type { TranscriptMessage } from "../../contracts/desktop-state";

export const ACTIVITY_MAX_CHARS = 80;
const EXCERPT_ITEMS = 30;
const EXCERPT_MAX_CHARS = 4000;

export function oneActivityLine(text: string): string | undefined {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) {
    return undefined;
  }
  return line.length > ACTIVITY_MAX_CHARS ? `${line.slice(0, ACTIVITY_MAX_CHARS - 3)}...` : line;
}

export function activityFromTranscript(
  transcript: readonly TranscriptMessage[],
): string | undefined {
  for (let index = transcript.length - 1; index >= 0; index -= 1) {
    const item = transcript[index]!;
    if (item.kind === "tool" && item.status === "running") {
      return oneActivityLine(item.label);
    }
  }
  for (let index = transcript.length - 1; index >= 0; index -= 1) {
    const item = transcript[index]!;
    if (item.kind === "message" && item.role === "assistant") {
      const lastLine = item.text
        .split("\n")
        .reverse()
        .find((line) => line.trim());
      const text = lastLine ? oneActivityLine(lastLine) : undefined;
      if (text) {
        return text;
      }
    }
  }
  for (let index = transcript.length - 1; index >= 0; index -= 1) {
    const item = transcript[index]!;
    if (item.kind === "tool") {
      return oneActivityLine(item.label);
    }
  }
  return undefined;
}

/** Replaces secret-looking tokens with "[redacted]" before text leaves for a summary. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\b(Bearer|Basic)\s+\S+/gi, "$1 [redacted]")
    .replace(
      /\b([A-Za-z0-9_.-]*(?:key|token|secret|password|passwd|pwd|auth|credential)[A-Za-z0-9_.-]*)(["']?\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+)/gi,
      "$1$2[redacted]",
    )
    .replace(
      /\b(?:sk-|sk_|pk_|rk_|ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|xox[abprs]-|AKIA|ASIA|AIza)[A-Za-z0-9_-]{8,}/g,
      "[redacted]",
    )
    .replace(/[A-Za-z0-9+_=-]{32,}/g, (match) =>
      /[A-Za-z]/.test(match) && /[0-9]/.test(match) ? "[redacted]" : match,
    );
}

/** Only assistant text (redacted) and tool names: no user text and no tool input. */
export function activityExcerpt(transcript: readonly TranscriptMessage[]): string {
  const lines: string[] = [];
  for (const item of transcript) {
    if (item.kind === "message" && item.role === "assistant") {
      lines.push(`Assistant: ${redactSecrets(item.text)}`);
    } else if (item.kind === "tool") {
      lines.push(`Tool: ${item.toolName}`);
    }
  }
  return lines.slice(-EXCERPT_ITEMS).join("\n").slice(-EXCERPT_MAX_CHARS);
}
