import type { Page } from "@playwright/test";

/** Drags the real mouse across `phrase` inside the assistant reply. */
export async function dragSelect(page: Page, phrase: string): Promise<void> {
  const box = await page.evaluate((target) => {
    const root = [...document.querySelectorAll(".timeline-item--assistant [data-annotation-root]")]
      .reverse()
      .find((element) => element.textContent?.includes(target));
    if (!root) throw new Error(`Missing reply text ${target}`);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.nodeValue?.indexOf(target) ?? -1;
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + target.length);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
    }
    throw new Error(`Phrase not in one text node: ${target}`);
  }, phrase);
  await page.mouse.move(box.left + 1, box.y);
  await page.mouse.down();
  await page.mouse.move(box.right - 1, box.y, { steps: 8 });
  await page.mouse.up();
}
