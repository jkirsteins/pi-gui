import { expect, test } from "@playwright/test";
import {
  formatCrossProjectMessage,
  parseCrossProjectMessage,
} from "../../contracts/thread-message";

test("reads back the project and thread a cross-project message came from", () => {
  const origin = { project: 'odd "name"\nwith a line', threadId: "ws-1:session-1" };
  const text = formatCrossProjectMessage(origin, "Run the checks.\n\nThen report.");
  expect(parseCrossProjectMessage(text)).toEqual({
    ...origin,
    body: "Run the checks.\n\nThen report.",
  });
});

test("ordinary messages carry no project origin", () => {
  expect(parseCrossProjectMessage("Run the checks.")).toBeNull();
  expect(parseCrossProjectMessage('[Message from project "x"]\n\nhello')).toBeNull();
  expect(
    parseCrossProjectMessage('Quote: [Message from project "a" in thread "b"]\n\nhi'),
  ).toBeNull();
});

test("origin header round-trips with and without a title", () => {
  const plain = { project: "pi-gui", threadId: "ws-1:session-1" };
  expect(formatCrossProjectMessage(plain, "Body.")).toBe(
    '[Message from project "pi-gui" in thread "ws-1:session-1"]\n\nBody.',
  );
  expect(parseCrossProjectMessage(formatCrossProjectMessage(plain, "Body."))).toEqual({
    ...plain,
    body: "Body.",
  });

  const titled = { ...plain, title: 'Odd "title" \\ with\na line' };
  const text = formatCrossProjectMessage(titled, "Body.\n\nMore.");
  expect(
    text.startsWith('[Message from project "pi-gui" in thread "ws-1:session-1" titled "'),
  ).toBe(true);
  expect(parseCrossProjectMessage(text)).toEqual({ ...titled, body: "Body.\n\nMore." });
  expect(parseCrossProjectMessage(text)?.title).toBe(titled.title);
});
