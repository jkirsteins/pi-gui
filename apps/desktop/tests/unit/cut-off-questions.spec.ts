import { expect, test } from "@playwright/test";
import { CUT_OFF_TURN_NOTICE, cutOffNotice } from "../../electron/conversation/cut-off-questions";

test("a cut-off lead is told to continue unless it shows a card again", () => {
  expect(cutOffNotice(true, false)).toBe(
    [
      "The app stopped while this thread was working, so its turn was cut off.",
      "A tool call that was running then has no result. It may have finished, finished in part or not started.",
      "Check the state of the work first, then continue from there. If your last tool call was set_stage, call it again so that its gate runs again.",
    ].join("\n"),
  );
  expect(cutOffNotice(true, false)).toBe(CUT_OFF_TURN_NOTICE);
  expect(cutOffNotice(true, true)).toBeUndefined();
  expect(cutOffNotice(false, true)).toBeUndefined();
  expect(cutOffNotice(false, false)).toBeUndefined();
});
