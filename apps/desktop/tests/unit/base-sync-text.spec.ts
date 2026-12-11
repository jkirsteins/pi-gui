import { expect, test } from "@playwright/test";
import { baseSyncSentence } from "../../src/app/base-sync-text";

test("the sentence for each state", () => {
  const sentence = (ahead: number, behind: number) =>
    baseSyncSentence({ base: "jk", upstream: "origin/jk", ahead, behind });
  expect(sentence(0, 0)).toBe("Up to date with origin/jk.");
  expect(sentence(1, 0)).toBe("jk has 1 commit not pushed to origin/jk.");
  expect(sentence(0, 3)).toBe("origin/jk has 3 commits not in your local jk.");
  expect(sentence(2, 1)).toBe(
    "jk and origin/jk have diverged. jk has 2 commits not pushed, and origin/jk has 1 commit not in your local jk.",
  );
});
