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

export function activityExcerpt(transcript: readonly TranscriptMessage[]): string {
  const lines: string[] = [];
  for (const item of transcript) {
    if (item.kind === "message") {
      lines.push(`${item.role === "user" ? "User" : "Assistant"}: ${item.text}`);
    } else if (item.kind === "tool") {
      lines.push(`Tool: ${item.label}`);
    }
  }
  return lines.slice(-EXCERPT_ITEMS).join("\n").slice(-EXCERPT_MAX_CHARS);
}
