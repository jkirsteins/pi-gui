export interface PromptRefineQuestion {
  readonly question: string;
  readonly options: readonly string[];
}

export type PromptRefineResult =
  | {
      readonly ok: true;
      readonly prompt: string;
      readonly questions: readonly PromptRefineQuestion[];
    }
  | { readonly ok: false; readonly reason: "no-model" | "failed" };
