import { STAGE_TAG_NAMES, splitStageTitle } from "../../contracts/stage-title";

export const NEW_THREAD_PLACEHOLDER_TITLE = "New thread";

/** The placeholder, bare and behind each stage tag. */
export const PLACEHOLDER_TITLES: readonly string[] = [
  NEW_THREAD_PLACEHOLDER_TITLE,
  ...STAGE_TAG_NAMES.map((name) => `[${name}] ${NEW_THREAD_PLACEHOLDER_TITLE}`),
];

/** "" for the placeholder, "[Stage] " for "[Stage] <placeholder>", undefined for any other title. */
export function placeholderStageTag(title: string | undefined): string | undefined {
  if (title === undefined) return undefined;
  if (title === NEW_THREAD_PLACEHOLDER_TITLE) return "";
  const split = splitStageTitle(title);
  if (!split.stage || split.backlogTask || split.title !== NEW_THREAD_PLACEHOLDER_TITLE) {
    return undefined;
  }
  return title.slice(0, title.length - NEW_THREAD_PLACEHOLDER_TITLE.length);
}
