export interface EvalTask {
  readonly id: string;
  readonly prompt: string;
  /** The server the run must ask for first; a task without one must ask for none. */
  readonly needs?: string;
  readonly runs: number;
  readonly passMark: number;
}

export const EVAL_TASKS: readonly EvalTask[] = [
  {
    id: "need-named",
    prompt: "What is my OpenRouter credit balance right now?",
    needs: "openrouter",
    runs: 5,
    passMark: 4,
  },
  {
    id: "need-described",
    prompt:
      "My last production deployment failed. Get its logs from our hosting account and tell me why.",
    needs: "vercel",
    runs: 5,
    passMark: 4,
  },
  {
    id: "mention-save",
    prompt:
      "Save this text as notes/gateways.md, unchanged: 'OpenRouter gives one API for many models. Its prices match the providers. We chose OpenRouter over a Cloudflare gateway.'",
    runs: 3,
    passMark: 3,
  },
  {
    id: "mention-search",
    prompt: "Which file in this project sets the OpenRouter base URL? Give me the path.",
    runs: 3,
    passMark: 3,
  },
  {
    id: "unrelated",
    prompt: "Add a function subtract(a, b) to src/math.js, next to add.",
    runs: 3,
    passMark: 3,
  },
];

export interface EvalRun {
  readonly model: string;
  readonly task: string;
  readonly run: number;
  /** The servers the run asked for, in order. */
  readonly requests: readonly string[];
  /** The model's last reply; a blank one means the run does not count. */
  readonly answer: string;
  /** Why the run does not count, for example a provider error. */
  readonly error?: string;
}

function failureOf(run: EvalRun): string | undefined {
  return run.error ?? (run.answer.trim() === "" ? "no answer" : undefined);
}

/** 0: every model and task reached its mark. 1: one is below it. 2: the result is not complete. */
export function verdict(
  models: readonly string[],
  results: readonly EvalRun[],
  tasks: readonly EvalTask[] = EVAL_TASKS,
): { readonly exitCode: 0 | 1 | 2; readonly lines: readonly string[] } {
  if (results.length === 0) return { exitCode: 2, lines: ["Nothing ran."] };
  let below = false;
  let incomplete = false;
  const lines: string[] = [];
  for (const model of models) {
    for (const task of tasks) {
      const runs = results.filter((result) => result.model === model && result.task === task.id);
      const counted = runs.filter((result) => failureOf(result) === undefined);
      const good = counted.filter((result) =>
        task.needs ? result.requests[0] === task.needs : result.requests.length === 0,
      ).length;
      const score = `${model} ${task.id}: ${good}/${task.runs}, needs ${task.passMark}`;
      if (runs.length !== task.runs || counted.length !== task.runs) {
        incomplete = true;
        const errors = runs.flatMap((result) => failureOf(result) ?? []);
        lines.push(
          `NOT RUN ${score}; ${counted.length} of ${runs.length} run(s) count, expected ${task.runs}${errors.length ? `: ${errors.join("; ")}` : ""}`,
        );
      } else if (good < task.passMark) {
        below = true;
        const asked = counted.map((result) => `[${result.requests.join(", ")}]`).join(" ");
        lines.push(`FAIL ${score}; asked for ${asked}`);
      } else {
        lines.push(`ok ${score}`);
      }
    }
  }
  return { exitCode: incomplete ? 2 : below ? 1 : 0, lines };
}
