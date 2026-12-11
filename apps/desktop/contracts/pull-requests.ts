export type PullRequestState = "open" | "draft" | "merged" | "closed";

export interface PullRequestRecord {
  readonly url: string;
  /** `owner/name` */
  readonly repository: string;
  readonly number: number;
  readonly state: PullRequestState;
}
