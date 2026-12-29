import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generatedRelative = "crates/pi-remote-protocol/generated/pi-remote-protocol.ts";
const phoneModules = [
  "apps/desktop/electron/remote/phone-projection.ts",
  "apps/desktop/electron/remote/phone-view.ts",
  "apps/desktop/electron/remote/phone-commands.ts",
];

function parse(relative) {
  const file = path.join(root, relative);
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
}

function isExported(node) {
  return (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export) !== 0;
}

function declaredName(node) {
  if (
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node)
  ) {
    return node.name.text;
  }
  return undefined;
}

function generatedNames() {
  const names = new Set();
  for (const statement of parse(generatedRelative).statements) {
    const name = declaredName(statement);
    if (name && isExported(statement)) names.add(name);
  }
  return names;
}

function desktopFiles() {
  return execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "apps/desktop"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter((file) => /\.(ts|tsx|mts)$/.test(file) && !file.endsWith(".d.ts"));
}

test("the desktop uses only the generated protocol types", () => {
  const names = generatedNames();
  assert.ok(names.has("Message") && names.has("StateSnapshot"), "generated names are read");

  const copies = [];
  for (const relative of desktopFiles()) {
    const visit = (node) => {
      const name = declaredName(node);
      if (name && names.has(name)) copies.push(`${relative}: declares ${name}`);
      ts.forEachChild(node, visit);
    };
    visit(parse(relative));
  }
  assert.deepEqual(copies, []);

  for (const relative of phoneModules) {
    const source = parse(relative);
    const imported = source.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        /(^|\/)crates\/pi-remote-protocol\/generated\/pi-remote-protocol$/.test(
          statement.moduleSpecifier.text,
        ),
    );
    assert.ok(imported, `${relative} imports its protocol types from the generated file`);
  }
});

function propertyNames(node) {
  return node.members
    .flatMap((member) =>
      ts.isPropertySignature(member) &&
      member.name &&
      (ts.isIdentifier(member.name) ||
        ts.isStringLiteral(member.name) ||
        ts.isNumericLiteral(member.name) ||
        ts.isNoSubstitutionTemplateLiteral(member.name))
        ? [member.name.text]
        : [],
    )
    .sort();
}

function shapesOf(source) {
  const shapes = [];
  const visit = (node) => {
    if (ts.isInterfaceDeclaration(node) || ts.isTypeLiteralNode(node)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      shapes.push({ names: propertyNames(node), line: line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return shapes.filter((shape) => shape.names.length > 0);
}

function keptShapes() {
  return new Set(
    shapesOf(parse(generatedRelative))
      .filter((shape) => shape.names.length >= 3 || shape.names.some((name) => name.includes("_")))
      .map((shape) => shape.names.join(",")),
  );
}

test("no desktop file hand-copies a generated protocol shape", () => {
  const kept = keptShapes();
  assert.ok(kept.size > 0, "generated shapes are read");
  const copies = [];
  for (const relative of desktopFiles()) {
    for (const shape of shapesOf(parse(relative))) {
      if (kept.has(shape.names.join(","))) {
        copies.push(
          `${relative}:${shape.line}: copies a generated shape {${shape.names.join(", ")}}`,
        );
      }
    }
  }
  assert.deepEqual(copies, []);
});

test("a copy with quoted keys counts as a copy", () => {
  const text = `interface Copy {
    "seq": number; 'base': number; projects?: unknown; threads?: unknown;
    removed_threads?: string[]; thread_order?: string[]; transcript?: unknown;
    cards?: unknown; mcp_waits?: unknown; queue?: unknown; merge_queue?: unknown; limits?: unknown;
    intent?: unknown; workflow?: unknown;
  }`;
  const source = ts.createSourceFile("fixture.ts", text, ts.ScriptTarget.Latest, true);
  const shapes = shapesOf(source);
  assert.equal(shapes.length, 1);
  assert.ok(keptShapes().has(shapes[0].names.join(",")));
});
