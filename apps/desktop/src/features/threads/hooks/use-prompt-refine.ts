import { useCallback, useMemo, useState, type SetStateAction } from "react";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import type { PromptRefineQuestion } from "../../../../contracts/prompt-refine";
import type { SessionExtensionDialogRecord } from "../../../../contracts/desktop-state";
import { newThreadRefineKey } from "../../../app/actions/action-keys";
import {
  dismissAction,
  logUnexpectedActionError,
  runAction,
  usePendingKeys,
} from "../../../app/actions/use-desktop-actions";

const NO_MODEL_MESSAGE = "Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in.";
const FAILED_MESSAGE = "Refine failed. Your draft is unchanged.";

interface RefineState {
  readonly undoDraft: string | undefined;
  readonly questions: readonly PromptRefineQuestion[];
  readonly questionIndex: number;
  readonly answered: number;
}

const IDLE: RefineState = { undoDraft: undefined, questions: [], questionIndex: 0, answered: 0 };

export function usePromptRefine(params: {
  readonly api: PiDesktopApi | undefined;
  readonly workspaceId: string | undefined;
  readonly prompt: string;
  readonly setPrompt: (value: SetStateAction<string>) => void;
  readonly setComposerError: (message: string | undefined) => void;
}) {
  const { api, workspaceId, prompt, setPrompt, setComposerError } = params;
  const [state, setState] = useState<RefineState>(IDLE);
  const key = newThreadRefineKey(workspaceId ?? "");
  const refining = usePendingKeys([key]).has(key);

  const refine = useCallback(() => {
    if (!api || !workspaceId || !prompt.trim()) return;
    const original = prompt;
    void runAction({
      key,
      label: "Refining prompt...",
      run: () => api.refinePrompt(workspaceId, original),
    })
      .then((outcome) => {
        if (outcome.kind === "skipped") return;
        const result = outcome.kind === "succeeded" ? outcome.value : undefined;
        if (result?.ok) {
          setComposerError(undefined);
          setPrompt(result.prompt);
          setState({
            undoDraft: original,
            questions: result.questions,
            questionIndex: 0,
            answered: 0,
          });
          return;
        }
        dismissAction(key);
        setComposerError(result?.reason === "no-model" ? NO_MODEL_MESSAGE : FAILED_MESSAGE);
      })
      .catch(logUnexpectedActionError);
  }, [api, key, prompt, setComposerError, setPrompt, workspaceId]);

  const answer = useCallback(
    (text: string) => {
      const question = state.questions[state.questionIndex];
      if (!question) return;
      const line = `- ${question.question} -> ${text}`;
      setPrompt((current) =>
        state.answered === 0
          ? `${current}\n\nAnswers to open questions:\n${line}`
          : `${current}\n${line}`,
      );
      setState((current) => ({
        ...current,
        questionIndex: current.questionIndex + 1,
        answered: current.answered + 1,
      }));
    },
    [setPrompt, state.answered, state.questionIndex, state.questions],
  );

  const skip = useCallback(() => {
    setState((current) => ({ ...current, questionIndex: current.questionIndex + 1 }));
  }, []);

  const undo = useCallback(() => {
    if (state.undoDraft === undefined) return;
    setPrompt(state.undoDraft);
    setState(IDLE);
  }, [setPrompt, state.undoDraft]);

  const reset = useCallback(() => setState(IDLE), []);

  const question = state.questions[state.questionIndex];
  const dialog = useMemo<SessionExtensionDialogRecord | undefined>(
    () =>
      question
        ? {
            kind: "select",
            requestId: `prompt-refine-${state.questionIndex}`,
            title: question.question,
            options: question.options,
          }
        : undefined,
    [question, state.questionIndex],
  );

  return {
    refining,
    canUndo: state.undoDraft !== undefined,
    dialog,
    refine,
    answer,
    skip,
    undo,
    reset,
  };
}
