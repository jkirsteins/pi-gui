import type { Locator, Page } from "@playwright/test";

/** What a control shows: a switch's checked state, a select's value, aria-pressed, else its text. */
function readShown(element: Element): string {
  if (element instanceof HTMLInputElement) return String(element.checked);
  if (element instanceof HTMLSelectElement) return element.value;
  return element.getAttribute("aria-pressed") ?? element.textContent?.trim() ?? "";
}

type Timed = Element & { shownAfter?: Promise<number> };
type Recorded = Element & { shownValues?: string[]; stopRecording?: boolean };

/**
 * Arms a timer in the page. After the next click or change anywhere it measures the time to the
 * first frame in which `target` shows `expected`. Call the result after that click.
 */
export async function timeToShow(
  target: Locator,
  expected: string,
): Promise<() => Promise<number>> {
  await target.evaluate(
    (element: Timed, { expected, read }) => {
      const load = new Function(`return (${read})`) as () => (element: Element) => string;
      const shown = load();
      element.shownAfter = new Promise((resolve) => {
        let started: number | undefined;
        const onInput = () => {
          if (started !== undefined) return;
          started = performance.now();
          const frame = () => {
            const elapsed = performance.now() - (started as number);
            if (shown(element) === expected || elapsed > 5_000) resolve(elapsed);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        };
        document.addEventListener("click", onInput, { capture: true, once: true });
        document.addEventListener("change", onInput, { capture: true, once: true });
      });
    },
    { expected, read: readShown.toString() },
  );
  return () => target.evaluate((element: Timed) => element.shownAfter as Promise<number>);
}

/** Records what `target` shows in every frame from now on. Call the result to stop and read. */
export async function recordShown(target: Locator): Promise<() => Promise<string[]>> {
  await target.evaluate((element: Recorded, read) => {
    const load = new Function(`return (${read})`) as () => (element: Element) => string;
    const shown = load();
    element.shownValues = [];
    element.stopRecording = false;
    const frame = () => {
      if (element.stopRecording) return;
      element.shownValues?.push(shown(element));
      requestAnimationFrame(frame);
    };
    frame();
  }, readShown.toString());
  return () =>
    target.evaluate((element: Recorded) => {
      element.stopRecording = true;
      return element.shownValues ?? [];
    });
}

/** How many elements `selector` matches, counting only those whose text contains `text`. */
export interface PageCondition {
  readonly selector: string;
  readonly text?: string;
  readonly count: number;
}

type Armed = Window & { conditionsShownAfter?: Promise<number> };

/**
 * Arms a timer in the page. It starts at the next click, or when the question that click asks is
 * answered, and ends at the first frame in which every condition holds. Call the result after that.
 */
export async function timeUntil(
  window: Page,
  conditions: readonly PageCondition[],
): Promise<() => Promise<number>> {
  await window.evaluate((conditions) => {
    const page = globalThis.window as unknown as Armed;
    page.conditionsShownAfter = new Promise((resolve) => {
      let started: number | undefined;
      const holds = () =>
        conditions.every(
          ({ selector, text, count }) =>
            [...document.querySelectorAll(selector)].filter(
              (element) => text === undefined || element.textContent?.includes(text),
            ).length === count,
        );
      const frame = () => {
        const elapsed = performance.now() - (started as number);
        if (holds() || elapsed > 5_000) resolve(elapsed);
        else requestAnimationFrame(frame);
      };
      const confirm = globalThis.window.confirm;
      globalThis.window.confirm = (message) => {
        globalThis.window.confirm = confirm;
        const answer = confirm.call(globalThis.window, message);
        started = performance.now();
        return answer;
      };
      document.addEventListener(
        "click",
        () => {
          started = performance.now();
          requestAnimationFrame(frame);
        },
        { capture: true, once: true },
      );
    });
  }, conditions);
  return () => window.evaluate(() => (globalThis.window as unknown as Armed).conditionsShownAfter!);
}
