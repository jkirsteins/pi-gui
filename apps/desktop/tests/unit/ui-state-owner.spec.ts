import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";

const ownerFile = join(__dirname, "../../electron/persistence/ui-state-persistence.ts");

test("the ui state owner exposes no raw writer", () => {
  const program = ts.createProgram([ownerFile], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(ownerFile);
  if (!source) throw new Error(`Cannot read ${ownerFile}`);
  const moduleSymbol = checker.getSymbolAtLocation(source);
  if (!moduleSymbol) throw new Error(`${ownerFile} is not a module`);

  const exports = checker.getExportsOfModule(moduleSymbol);
  expect(exports.map((symbol) => symbol.name).sort()).toEqual([
    "UiStatePersistence",
    "UiStateSnapshot",
  ]);

  const ownerClass = exports.find((symbol) => symbol.name === "UiStatePersistence")!;
  // TypeScript `private` members count on purpose: `owner["name"]` still reaches them.
  const members = checker
    .getPropertiesOfType(checker.getDeclaredTypeOfSymbol(ownerClass))
    .map((symbol) => symbol.name)
    .filter((name) => !name.startsWith("#") && !name.startsWith("__#"))
    .sort();
  expect(members).toEqual(
    [
      "block",
      "flushNow",
      "holdScheduledSavesForTest",
      "load",
      "markReady",
      "migrateLegacyChildren",
      "ready",
      "requestSave",
    ].sort(),
  );
});
