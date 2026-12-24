import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(iosDir, name), "utf8");

// The block of the first `{` after `head`, found by counting braces.
function blockAfter(source, head) {
  const found = head.exec(source);
  assert.ok(found, `no match for ${head}`);
  const open = source.indexOf("{", found.index + found[0].length);
  assert.ok(open >= 0, "no block after the match");
  let depth = 0;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === "{") depth += 1;
    if (source[at] === "}") depth -= 1;
    if (depth === 0) return { start: found.index, end: at + 1, body: source.slice(open + 1, at) };
  }
  throw new Error("the braces do not close");
}

// Throws when the sources lack the row or the form wired to the core.
function check({ sheet, form, theme }) {
  assert.match(theme, /static\s+let\s+newProject\s*=\s*"folder\.badge\.plus"/);

  const listEnd = sheet.indexOf("ForEach(newThread.projects");
  assert.ok(listEnd >= 0, "the project list has no ForEach");
  const afterList = sheet.slice(listEnd);
  const row = blockAfter(afterList, /if\s+core\.view\.newProject\.available\s*/).body;
  assert.match(row, /Text\("New project\.\.\."\)/);
  assert.match(row, /Theme\.Icon\.newProject/);
  assert.equal((row.match(/Theme\.Palette\.accent/g) ?? []).length >= 2, true, "row is not accent");
  assert.match(row, /core\.send\(\.openNewProject\)/);

  for (const text of ["Location", "Name", "Creates ", "What do you want to build?"]) {
    assert.ok(form.includes(`"${text}`), `the form lacks "${text}"`);
  }
  assert.match(form, /\.createProject\(\s*baseFolder:[^)]*name:[^)]*text:/);
  assert.match(form, /newProject\.error/);

  const clears = form
    .split("\n")
    .filter(
      (line) => /\b(name|text|baseFolder)\s*=\s*(""|nil\b)/.test(line) && !line.includes("var "),
    );
  assert.deepEqual(clears, [], "the form clears a field");
}

test("new project sheet: the row and the form are wired to the core", () => {
  const sources = {
    sheet: read("Pi/Views/NewThreadSheet.swift"),
    form: read("Pi/Views/NewProjectForm.swift"),
    theme: read("Pi/Theme/Theme.swift"),
  };
  check(sources);

  assert.throws(
    () => check({ ...sources, sheet: sources.sheet.replace("New project...", "More") }),
    "a sheet without the row passes",
  );
  assert.throws(
    () =>
      check({
        ...sources,
        form: sources.form.replaceAll("newProject.error", "newProject.pending"),
      }),
    "a form without the error passes",
  );
  const at = sources.sheet.indexOf("ForEach(newThread.projects");
  const guard = blockAfter(sources.sheet.slice(at), /if\s+core\.view\.newProject\.available\s*/);
  const outside =
    sources.sheet.slice(0, at + guard.start) +
    `if core.view.newProject.available { EmptyView() }\n` +
    guard.body +
    sources.sheet.slice(at + guard.end);
  assert.notEqual(outside, sources.sheet, "the mutation changed nothing");
  assert.throws(() => check({ ...sources, sheet: outside }), "a row outside the guard passes");
  const sent = sources.form.replace(
    /(core\.send\(\s*\.createProject\([^)]*\)\s*\))/,
    '$1\n        name = ""',
  );
  assert.notEqual(sent, sources.form, "the mutation found no send to follow");
  assert.throws(() => check({ ...sources, form: sent }), "a form that clears the name passes");
});
