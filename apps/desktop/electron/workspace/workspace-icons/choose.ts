import type { WorkspaceIconCandidate } from "./scan";

export interface WorkspaceIconPickRequest {
  readonly projectName: string;
  readonly candidatePaths: readonly string[];
}

/** Resolves to one of the request's paths, or null when there is no usable answer. */
export type WorkspaceIconPicker = (request: WorkspaceIconPickRequest) => Promise<string | null>;

/**
 * Orders candidates best first: the chosen one, then the rest by rank. One candidate needs no
 * model; with several, an answer outside the list or a failed request leaves the ranking alone.
 */
export async function chooseWorkspaceIcons(
  candidates: readonly WorkspaceIconCandidate[],
  options: { readonly projectName: string; readonly pick?: WorkspaceIconPicker },
): Promise<WorkspaceIconCandidate[]> {
  if (candidates.length < 2 || !options.pick) return [...candidates];
  let answer: string | null = null;
  try {
    answer = await options.pick({
      projectName: options.projectName,
      candidatePaths: candidates.map((candidate) => candidate.path),
    });
  } catch {
    answer = null;
  }
  const chosen = candidates.find((candidate) => candidate.path === answer?.trim());
  return chosen
    ? [chosen, ...candidates.filter((candidate) => candidate !== chosen)]
    : [...candidates];
}
