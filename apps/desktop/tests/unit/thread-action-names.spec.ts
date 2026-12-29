import { expect, test } from "@playwright/test";
import { nameChanges } from "../../contracts/client-core";

test("a name that differs only in a lone surrogate is a change", () => {
  expect(nameChanges("\uFFFD", "\uD83D")).toBe(true);
  expect(nameChanges("\uD83D", "\uD83D")).toBe(false);
  expect(nameChanges("Alpha", "")).toBe(false);
  expect(nameChanges("Alpha", "Beta")).toBe(true);
});
