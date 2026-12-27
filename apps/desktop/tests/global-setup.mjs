// One temp folder for the whole test run: the tests and the apps they start make their temp
// folders inside it, and it is deleted when the run ends.
import { endTestTemp, startTestTemp } from "../../../scripts/test-temp.mjs";

export default function globalSetup() {
  const root = startTestTemp();
  return () => endTestTemp(root);
}
