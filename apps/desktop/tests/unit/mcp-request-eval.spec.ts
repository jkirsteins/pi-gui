import { expect, test } from "@playwright/test";
import {
  EVAL_TASKS,
  verdict,
  type EvalRun,
  type EvalTask,
} from "../../scripts/mcp-request-eval/verdict";

const MODELS = ["m/one", "m/two"];

/** Full results at the pass mark: each needs-a-server task misses as often as it may. */
function atTheMark(): EvalRun[] {
  return MODELS.flatMap((model) =>
    EVAL_TASKS.flatMap((task: EvalTask) =>
      Array.from({ length: task.runs }, (_, run) => ({
        model,
        task: task.id,
        run,
        requests: task.needs && run < task.passMark ? [task.needs] : [],
        answer: "Done",
      })),
    ),
  );
}

/** The results with one run of `m/two` changed, or dropped when `change` gives undefined. */
function changed(
  task: string,
  run: number,
  change: (result: EvalRun) => EvalRun | undefined,
): EvalRun[] {
  return atTheMark().flatMap((result) =>
    result.model === "m/two" && result.task === task && result.run === run
      ? (change(result) ?? [])
      : result,
  );
}

test("the verdict fails missed and stray requests and never passes runs that did not happen", () => {
  expect(verdict(MODELS, atTheMark()).exitCode).toBe(0);

  const faults: [number, string, EvalRun[]][] = [
    [1, "need-named", changed("need-named", 0, (result) => ({ ...result, requests: [] }))],
    [
      1,
      "need-described",
      changed("need-described", 0, (result) => ({
        ...result,
        requests: ["openrouter", "vercel"],
      })),
    ],
    [1, "unrelated", changed("unrelated", 1, (result) => ({ ...result, requests: ["vercel"] }))],
    [2, "mention-save", changed("mention-save", 2, (result) => ({ ...result, error: "429" }))],
    [2, "mention-search", changed("mention-search", 0, () => undefined)],
    [2, "mention-save", changed("mention-save", 1, (result) => ({ ...result, answer: " \n" }))],
    [
      2,
      "mention-save",
      [
        ...atTheMark(),
        ...changed("mention-save", 0, (result) => ({ ...result, error: "429" })).filter(
          (result) => result.model === "m/two" && result.task === "mention-save",
        ),
      ],
    ],
  ];
  for (const [exitCode, task, results] of faults) {
    const got = verdict(MODELS, results);
    expect([task, got.exitCode]).toEqual([task, exitCode]);
    const fault = got.lines.filter((line) => !line.startsWith("ok "));
    expect(fault).toHaveLength(1);
    expect(fault[0]).toContain("m/two");
    expect(fault[0]).toContain(task);
  }

  const nothing = verdict(MODELS, []);
  expect(nothing.exitCode).toBe(2);
  expect(nothing.lines.join("\n")).toContain("Nothing ran");
});
