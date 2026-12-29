import type { Locator } from "@playwright/test";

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
