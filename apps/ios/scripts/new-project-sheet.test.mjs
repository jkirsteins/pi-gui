import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// The source without its comments, so commented-out code does not count.
const read = (name) => withoutComments(fs.readFileSync(path.join(iosDir, name), "utf8"));

// Swift block comments nest, and a comment sign in a string is text.
function withoutComments(source) {
  const code = /"(?:\\.|[^"\\\n])*"|\/\/.*|\/\*|[\s\S]/y;
  const comment = /\/\*|\*\/|[\s\S]/y;
  let kept = "";
  let depth = 0;
  for (let at = 0; at < source.length;) {
    const next = depth > 0 ? comment : code;
    next.lastIndex = at;
    const [token] = next.exec(source);
    at += token.length;
    if (token === "/*") depth += 1;
    else if (depth > 0) depth -= token === "*/" ? 1 : 0;
    else if (!token.startsWith("//")) kept += token;
  }
  return kept;
}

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

// Throws when the sources lack the entry or the form wired to the core.
function check({ sheet, form, theme }) {
  assert.match(theme, /static\s+let\s+newProject\s*=\s*"folder\.badge\.plus"/);

  const menu = blockAfter(sheet, /var\s+projectMenu\b[\s\S]*?\bMenu\s*(?=\{)/).body;
  const entry = blockAfter(menu, /if\s+core\.view\.newProject\.available\s*/).body;
  assert.match(entry, /Button\s*\{/);
  assert.match(entry, /Label\("New project\.\.\.",\s*systemImage:\s*Theme\.Icon\.newProject\)/);
  assert.match(entry, /core\.send\(\.openNewProject\)/);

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

test("new project sheet: the entry and the form are wired to the core", () => {
  const sources = {
    sheet: read("Pi/Views/NewThreadSheet.swift"),
    form: read("Pi/Views/NewProjectForm.swift"),
    theme: read("Pi/Theme/Theme.swift"),
  };
  check(sources);

  assert.throws(
    () => check({ ...sources, sheet: sources.sheet.replace("New project...", "More") }),
    "a sheet without the entry passes",
  );
  for (const comment of ["// $&", "/* $& */", "/* outer /* nested */ $& */"]) {
    const unsent = sources.sheet.replace("core.send(.openNewProject)", comment);
    assert.throws(
      () => check({ ...sources, sheet: withoutComments(unsent) }),
      `an entry with the send in "${comment}" passes`,
    );
  }
  assert.throws(
    () =>
      check({
        ...sources,
        form: sources.form.replaceAll("newProject.error", "newProject.pending"),
      }),
    "a form without the error passes",
  );
  const guard = blockAfter(sources.sheet, /if\s+core\.view\.newProject\.available\s*/);
  const outside =
    sources.sheet.slice(0, guard.start) +
    `if core.view.newProject.available { EmptyView() }\n` +
    guard.body +
    sources.sheet.slice(guard.end);
  assert.notEqual(outside, sources.sheet, "the mutation changed nothing");
  assert.throws(() => check({ ...sources, sheet: outside }), "an entry outside the guard passes");
  const sent = sources.form.replace(
    /(core\.send\(\s*\.createProject\([^)]*\)\s*\))/,
    '$1\n        name = ""',
  );
  assert.notEqual(sent, sources.form, "the mutation found no send to follow");
  assert.throws(() => check({ ...sources, form: sent }), "a form that clears the name passes");
});
