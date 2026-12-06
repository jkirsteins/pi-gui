// Edit this file to tune how thread titles are written.

export const THREAD_TITLE_SYSTEM_PROMPT = [
  "You generate concise UI thread titles for a coding assistant.",
  "Return only the title text.",
  "Keep it short, usually 2 to 5 words.",
  "Use the same language as the source message.",
  "Preserve ticket IDs exactly.",
  "No markdown, quotes, labels, or trailing punctuation.",
].join("\n");

export const THREAD_TITLE_INSTRUCTION = [
  "Generate a short UI thread title for the user's first message.",
  "Return only the title.",
].join("\n");
