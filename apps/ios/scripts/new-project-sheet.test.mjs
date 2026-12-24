import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(iosDir, name), "utf8");

// Throws when the sources lack the row or the form wired to the core.
function check({ sheet, form, theme }) {
  assert.match(theme, /static\s+let\s+newProject\s*=\s*"folder\.badge\.plus"/);

  const listEnd = sheet.indexOf("ForEach(newThread.projects");
  assert.ok(listEnd >= 0, "the project list has no ForEach");
  const afterList = sheet.slice(listEnd);
  const guarded = afterList.match(/if\s+core\.view\.newProject\.available\s*\{([\s\S]*)/);
  assert.ok(guarded, "the row is not inside a check of newProject.available");
  const row = guarded[1];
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
    .filter((line) => /\b(name|text|baseFolder)\s*=\s*(""|nil\b)/.test(line) && !line.includes("var "));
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
    () => check({ ...sources, form: sources.form.replaceAll("newProject.error", "newProject.pending") }),
    "a form without the error passes",
  );
  const sent = sources.form.replace(/(core\.send\(\s*\.createProject\([^)]*\)\s*\))/, '$1\n        name = ""');
  assert.notEqual(sent, sources.form, "the mutation found no send to follow");
  assert.throws(() => check({ ...sources, form: sent }), "a form that clears the name passes");
});
