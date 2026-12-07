// Edit this file to tune how a project's icon file is chosen.

export const WORKSPACE_ICON_SYSTEM_PROMPT = [
  "You choose which image file is the app icon of a software project.",
  "You are given the project name and a list of candidate file paths relative to the project folder.",
  "Return exactly one path from the list, copied unchanged, and nothing else.",
  "Prefer the canonical icon of the main app named like the project over docs, examples or secondary apps.",
].join("\n");

export const WORKSPACE_ICON_INSTRUCTION = [
  "Pick the one candidate that is this project's app icon.",
  "Return only the path.",
].join("\n");
