// Keeps client logic in the shared Rust core: the crate graph, the items moved into the core, and
// a ratchet that stops the window's TypeScript from growing.
// Usage: node scripts/check-client-core-owner.mjs [--area crates|transcript|drafts|outgoing|thread-list|thread-actions|ratchet] [--write]
import { spawnSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const cargoEnv = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};
const REMEDY = "new client logic belongs in the core (crates/pi-client-core), not in TypeScript";
const RATCHET_FILE = "scripts/client-core-ratchet.json";
const REMOTE_SRC = "crates/pi-remote-core/src";
const WINDOW_CLIENT = "crates/pi-client-wasm/src/client.rs";
const DESKTOP_STATE = "apps/desktop/contracts/desktop-state.ts";
const APP_STATE = "apps/desktop/src/app/desktop-app-state.ts";
const DRAFT_HOOK = "apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts";
const COMPOSER_HOOK = "apps/desktop/src/features/conversation/hooks/use-session-composer.tsx";
const FACADE = "apps/desktop/contracts/client-core.ts";

// ---------------------------------------------------------------- crate graph

export function cargoTree(root, args) {
  const result = spawnSync("cargo", ["tree", ...args, "-e", "normal", "--prefix", "none"], {
    cwd: root,
    env: cargoEnv,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`cargo tree ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout
    .split("\n")
    .map((line) => line.trim().split(" ")[0])
    .filter(Boolean);
}

export function crateErrors(root) {
  const errors = [];
  const phone = cargoTree(root, ["-p", "pi-remote-core"]);
  const window = cargoTree(root, ["-p", "pi-client-wasm", "--target", "wasm32-unknown-unknown"]);
  const core = [...new Set(cargoTree(root, ["-p", "pi-client-core"]))];
  if (!phone.includes("pi-client-core"))
    errors.push("pi-remote-core does not depend on pi-client-core.");
  if (!window.includes("pi-client-core"))
    errors.push("pi-client-wasm does not depend on pi-client-core.");
  if (core.length !== 1 || core[0] !== "pi-client-core") {
    errors.push(`pi-client-core must have no dependencies, but lists ${core.join(", ")}.`);
  }
  for (const crate of ["pi-client-core", "pi-client-wasm"]) {
    const manifest = readFileSync(path.join(root, "crates", crate, "Cargo.toml"), "utf8");
    if (!/^\[lints\]\s*\nworkspace\s*=\s*true/m.test(manifest)) {
      errors.push(`crates/${crate}/Cargo.toml must have [lints] with workspace = true.`);
    }
  }
  return errors;
}

// ---------------------------------------------------------------- TypeScript helpers

const kindOf = (file) => (file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const parseTs = (root, file) =>
  ts.createSourceFile(
    file,
    readFileSync(path.join(root, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    kindOf(file),
  );

function bindingNames(name, into) {
  if (ts.isIdentifier(name)) into.push(name.text);
  else
    for (const element of name.elements)
      if (!ts.isOmittedExpression(element)) bindingNames(element.name, into);
  return into;
}

function declaredNames(source) {
  const names = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node)) bindingNames(node.name, names);
    else if (ts.isFunctionDeclaration(node) && node.name) names.push(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

function windowCoreCalls(node) {
  const calls = [];
  const visit = (child) => {
    if (
      ts.isCallExpression(child) &&
      ts.isPropertyAccessExpression(child.expression) &&
      ts.isIdentifier(child.expression.expression) &&
      child.expression.expression.text === "windowCore"
    ) {
      calls.push(child.expression.name.text);
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return calls;
}

// A function whose body only returns a call to an import from contracts/client-core.ts, or a const bound to one.
function wrapperErrors(root, file, name, target) {
  const source = parseTs(root, file);
  const imported = new Set();
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      /(^|\/)client-core$/.test(statement.moduleSpecifier.text) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const element of statement.importClause.namedBindings.elements) {
        if (!element.isTypeOnly) imported.add(element.name.text);
      }
    }
  }
  const onlyCall = (expression, parameters) =>
    expression &&
    ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    imported.has(expression.expression.text) &&
    (target === undefined || expression.expression.text === target || imported.has(target)) &&
    expression.arguments.every(
      (argument) => ts.isIdentifier(argument) && parameters.has(argument.text),
    );
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) {
      const body = statement.body?.statements ?? [];
      const ok =
        body.length === 1 &&
        ts.isReturnStatement(body[0]) &&
        onlyCall(
          body[0].expression,
          new Set(statement.parameters.map((parameter) => parameter.name.getText(source))),
        );
      return ok
        ? []
        : [
            `${file}: ${name} must only return a call to the shared core's import from contracts/client-core.ts; ${REMEDY}.`,
          ];
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) {
          const init = declaration.initializer;
          return init && ts.isIdentifier(init) && imported.has(init.text)
            ? []
            : [
                `${file}: ${name} must be bound to an import from contracts/client-core.ts; ${REMEDY}.`,
              ];
        }
      }
    }
  }
  return [`${file}: ${name} is missing; ${REMEDY}.`];
}

function tsAbsentErrors(root, file, names) {
  const declared = declaredNames(parseTs(root, file));
  return names
    .filter((name) => declared.includes(name))
    .map((name) => `${file}: declares ${name} again; ${REMEDY}.`);
}

const VOID_CALLS = new Set(["draftSaveDone", "showComposerError"]);

// The methods of windowCore called inside `scope` whose result is used.
function usedCoreCalls(source, scope) {
  const identifierCounts = new Map();
  const count = (node) => {
    if (ts.isIdentifier(node))
      identifierCounts.set(node.text, (identifierCounts.get(node.text) ?? 0) + 1);
    ts.forEachChild(node, count);
  };
  count(source);
  const used = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "windowCore"
    ) {
      const method = node.expression.name.text;
      const parent = node.parent;
      const thrownAway =
        ts.isExpressionStatement(parent) ||
        ts.isVoidExpression(parent) ||
        (ts.isBinaryExpression(parent) &&
          parent.operatorToken.kind === ts.SyntaxKind.CommaToken &&
          parent.left === node) ||
        (ts.isVariableDeclaration(parent) &&
          ts.isIdentifier(parent.name) &&
          (identifierCounts.get(parent.name.text) ?? 0) < 2);
      if (VOID_CALLS.has(method) || !thrownAway) used.push(method);
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return used;
}

function tsCallErrors(root, file, methods) {
  const source = parseTs(root, file);
  const used = usedCoreCalls(source, source);
  return methods
    .filter((method) => !used.includes(method))
    .map((method) => `${file}: does not use the result of windowCore.${method}; ${REMEDY}.`);
}

function listenerCallErrors(root, file, listener, method) {
  const source = parseTs(root, file);
  let found = false;
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === listener
    ) {
      for (const argument of node.arguments)
        if (usedCoreCalls(source, argument).includes(method)) found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found
    ? []
    : [
        `${file}: the ${listener} listener does not use the result of windowCore.${method}; ${REMEDY}.`,
      ];
}

// The functions of each file that hold a moved list, card or workflow-order rule.
const CONTRACTS = "apps/desktop/contracts";
const THREAD_LIST_FUNCTIONS = {
  "thread-groups": [
    "threadIndicator",
    "quietMark",
    "ciSource",
    "runningSource",
    "rolledUpWorkers",
    "folderActivity",
    "threadHistoryPreview",
    "buildThreadSidebarModel",
    "flattenThreadTrees",
    "visibleThreadShortcutOrder",
    "comparePinnedThreads",
  ],
  "thread-recency": ["compareByRecency", "recencyBucketId"],
  "task-threads": [
    "workflowLeadOf",
    "topThreadOf",
    "taskLeadOf",
    "readOnlyEntryOf",
    "taskThreadsOf",
  ],
  "workflow-cards": [
    "decidesPlanChanges",
    "leadCardsForUser",
    "cardRoute",
    "threadCards",
    "notificationTarget",
  ],
  "workflow-order": [
    "compareWorkflowNodes",
    "workflowSteps",
    "directBlockers",
    "isQueued",
    "sharedBlockers",
    "relatedTasks",
    "milestoneName",
    "checkMilestones",
    "nextMilestones",
  ],
  "workflow-progress": ["workflowNodeKind", "workflowCounts", "workflowProgressText"],
  "archive-family": ["descendantThreads", "workflowTreeOf", "archiveOrderUnder"],
  "lead-decisions": ["resolveDecisions", "resolvedValues"],
  workflows: ["blockingDependencies"],
  "stage-title": ["isFinishedStage", "shownStage"],
  "thread-list-facts": ["isTaskWorkspace"],
};
const THREAD_LIST_FACTS = `${CONTRACTS}/thread-list-facts.ts`;
// workflows.ts is mostly main's plan editing, so it has no ratchet entry.
const THREAD_LIST_FILES = [
  ...Object.keys(THREAD_LIST_FUNCTIONS)
    .filter((name) => name !== "workflows" && name !== "thread-list-facts")
    .map((name) => `${CONTRACTS}/${name}.ts`),
  THREAD_LIST_FACTS,
];

function importedValues(source, module) {
  const names = [];
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === module &&
      !statement.importClause?.isTypeOnly &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const element of statement.importClause.namedBindings.elements) {
        if (!element.isTypeOnly) names.push(element.name.text);
      }
    }
  }
  return names;
}

function topLevelFunctions(source) {
  const functions = new Map();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      functions.set(statement.name.text, statement.body);
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && initializer && ts.isArrowFunction(initializer)) {
          functions.set(name.text, initializer.body);
        }
      }
    }
  }
  return functions;
}

// Whether the node, or a node below it, is a call or `new` of a name in `backed`.
function holdsBackedCall(node, backed) {
  if (
    (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
    ts.isIdentifier(node.expression) &&
    backed.has(node.expression.text)
  )
    return true;
  return ts.forEachChild(node, (child) => holdsBackedCall(child, backed) || undefined) ?? false;
}

function namesAny(node, names) {
  if (ts.isIdentifier(node)) return names.has(node.text);
  if (ts.isPropertyAccessExpression(node)) return namesAny(node.expression, names);
  if (ts.isPropertyAssignment(node)) return namesAny(node.initializer, names);
  return ts.forEachChild(node, (child) => namesAny(child, names) || undefined) ?? false;
}

// Whether a core result reaches the body's return value, directly or through local bindings.
function returnsResultOf(body, backed) {
  if (!ts.isBlock(body)) return holdsBackedCall(body, backed);
  const bindings = [];
  const returns = [];
  const visit = (node, ownReturns) => {
    if (ts.isVariableDeclaration(node) && node.initializer) bindings.push(node);
    if (ownReturns && ts.isReturnStatement(node) && node.expression) returns.push(node.expression);
    const inner = ts.isFunctionLike(node);
    ts.forEachChild(node, (child) => visit(child, ownReturns && !inner));
  };
  visit(body, true);
  const tainted = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const { name, initializer } of bindings) {
      if (!holdsBackedCall(initializer, backed) && !namesAny(initializer, tainted)) continue;
      for (const bound of bindingNames(name, [])) {
        if (tainted.has(bound)) continue;
        tainted.add(bound);
        grew = true;
      }
    }
  }
  return returns.some(
    (expression) => holdsBackedCall(expression, backed) || namesAny(expression, tainted),
  );
}

// The names of a file's functions whose result comes from the core, directly or through another.
function coreBacked(source, imports) {
  const functions = topLevelFunctions(source);
  const backed = new Set(imports);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, body] of functions) {
      if (!backed.has(name) && returnsResultOf(body, backed)) {
        backed.add(name);
        grew = true;
      }
    }
  }
  return backed;
}

function threadListWrapperErrors(root) {
  if (!existsSync(path.join(root, THREAD_LIST_FACTS)))
    return [`${THREAD_LIST_FACTS} is missing; ${REMEDY}.`];
  const facts = parseTs(root, THREAD_LIST_FACTS);
  const factsBacked = coreBacked(facts, importedValues(facts, "./client-core"));
  return Object.entries(THREAD_LIST_FUNCTIONS).flatMap(([name, functions]) => {
    const file = `${CONTRACTS}/${name}.ts`;
    const source = parseTs(root, file);
    const backed = coreBacked(source, [
      ...importedValues(source, "./client-core"),
      ...importedValues(source, "./thread-list-facts").filter((value) => factsBacked.has(value)),
    ]);
    return functions
      .filter((fn) => !topLevelFunctions(source).has(fn) || !backed.has(fn))
      .map((fn) => `${file}: ${fn} must use the result of a call to the shared core; ${REMEDY}.`);
  });
}

// The functions of each file that hold a moved thread or project action rule.
const ACTION_FACTS = `${CONTRACTS}/thread-action-facts.ts`;
const STATE_PATCHES = "apps/desktop/src/app/actions/state-patches.ts";
const THREAD_MENU = "apps/desktop/src/features/threads/thread-actions.tsx";
const THREAD_HOOK = "apps/desktop/src/features/threads/hooks/use-thread-actions.ts";
const PROJECT_HOOK = "apps/desktop/src/features/threads/hooks/use-workspace-menu.tsx";
const COMPOSER_PANEL = "apps/desktop/src/features/conversation/composer-panel.tsx";
const APP = "apps/desktop/src/app/App.tsx";
const THREAD_ACTION_FUNCTIONS = {
  [`${CONTRACTS}/archive-family.ts`]: [
    "selectionAfterArchivingFamily",
    "selectionAfterArchiving",
    "archiveFamilyOf",
    "selectionAfterHeldArchive",
    "selectionAfterArchive",
  ],
  [STATE_PATCHES]: [
    "renameSessionPatch",
    "pinSessionPatch",
    "renameWorkspacePatch",
    "archiveSessionPatch",
    "restoreSessionPatch",
  ],
  [THREAD_MENU]: ["buildThreadActions"],
};
// The composer hook asks the window core's `stopBegin` instead, which applies `can_stop`.
const THREAD_ACTION_CALLS = {
  [COMPOSER_PANEL]: "canStop",
  [APP]: "canFork",
  [THREAD_HOOK]: "nameChanges",
  [PROJECT_HOOK]: "nameChanges",
};
const PHONE_ACTION_CALLS = {
  "crates/pi-remote-core/src/archive.rs": ["archive_asks", "question", "change_of"],
  "crates/pi-remote-core/src/header.rs": ["archive_asks", "name_changes", "question"],
  "crates/pi-remote-core/src/app.rs": ["can_stop"],
};
const QUESTION_TEXTS = [
  "It is not done.",
  "This removes the git worktree from disk",
  "from the sidebar? This will not delete",
  "from the desktop app? This will not delete",
];
const THREAD_ACTION_FILES = [
  ...new Set([
    ...Object.keys(THREAD_ACTION_FUNCTIONS),
    ...Object.keys(THREAD_ACTION_CALLS),
    COMPOSER_HOOK,
    ACTION_FACTS,
  ]),
];

function threadActionWrapperErrors(root) {
  const missing = [ACTION_FACTS, THREAD_LIST_FACTS].filter(
    (file) => !existsSync(path.join(root, file)),
  );
  if (missing.length) return missing.map((file) => `${file} is missing; ${REMEDY}.`);
  // What a facts file exports with a core result counts as the core's where it is imported.
  const factsBacked = (file) => {
    const source = parseTs(root, file);
    return coreBacked(source, importedValues(source, "./client-core"));
  };
  const facts = { "thread-action-facts": ACTION_FACTS, "thread-list-facts": THREAD_LIST_FACTS };
  const backedFacts = Object.fromEntries(
    Object.entries(facts).map(([name, file]) => [name, factsBacked(file)]),
  );
  return Object.entries(THREAD_ACTION_FUNCTIONS).flatMap(([file, functions]) => {
    const source = parseTs(root, file);
    const imports = source.statements
      .filter(ts.isImportDeclaration)
      .map((statement) => statement.moduleSpecifier.text)
      .flatMap((module) => {
        const name = path.posix.basename(module);
        const values = importedValues(source, module);
        if (name === "client-core") return values;
        return values.filter((value) => backedFacts[name]?.has(value));
      });
    const backed = coreBacked(source, imports);
    return functions
      .filter((fn) => !topLevelFunctions(source).has(fn) || !backed.has(fn))
      .map((fn) => `${file}: ${fn} must use the result of a call to the shared core; ${REMEDY}.`);
  });
}

// Whether the file uses the result of a call to `name` imported from contracts/client-core.ts.
function usesImportedCall(source, name) {
  const imported = source.statements
    .filter(ts.isImportDeclaration)
    .map((statement) => statement.moduleSpecifier.text)
    .filter((module) => path.posix.basename(module) === "client-core")
    .some((module) => importedValues(source, module).includes(name));
  let used = false;
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name &&
      !ts.isExpressionStatement(node.parent) &&
      !ts.isVoidExpression(node.parent)
    )
      used = true;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return imported && used;
}

function threadActionCallErrors(root) {
  return Object.entries(THREAD_ACTION_CALLS)
    .filter(([file, name]) => !usesImportedCall(parseTs(root, file), name))
    .map(([file, name]) => `${file}: does not use the result of the core's ${name}; ${REMEDY}.`);
}

// ---------------------------------------------------------------- Rust helpers

// The source text without comments; string and character literals are kept.
function stripRustComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const two = text.slice(i, i + 2);
    if (two === "//") {
      while (i < text.length && text[i] !== "\n") i += 1;
      out += "\n";
    } else if (two === "/*") {
      let depth = 1;
      i += 2;
      while (i < text.length && depth > 0) {
        if (text.slice(i, i + 2) === "/*") ((depth += 1), (i += 1));
        else if (text.slice(i, i + 2) === "*/") ((depth -= 1), (i += 1));
        i += 1;
      }
      i -= 1;
    } else if (text[i] === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      out += text.slice(i, end + 1);
      i = end;
    } else {
      out += text[i];
    }
  }
  return out;
}

function rustFiles(root, dir) {
  const files = [];
  const walk = (folder) => {
    for (const entry of readdirSync(path.join(root, folder))) {
      const relative = `${folder}/${entry}`;
      if (statSync(path.join(root, relative)).isDirectory()) walk(relative);
      else if (entry.endsWith(".rs")) files.push(relative);
    }
  };
  walk(dir);
  return files;
}

const rustSource = (root, file) => stripRustComments(readFileSync(path.join(root, file), "utf8"));

function structFields(root, file, struct) {
  const text = rustSource(root, file);
  const start = text.search(new RegExp(`\\bstruct\\s+${struct}\\b[^{;]*\\{`));
  if (start < 0) return undefined;
  const open = text.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (; end < text.length; end += 1) {
    if (text[end] === "{") depth += 1;
    else if (text[end] === "}" && --depth === 0) break;
  }
  const body = text.slice(open + 1, end).replace(/#\[[^\]]*\]/g, "");
  const fields = [];
  let level = 0;
  let current = "";
  for (const char of body) {
    if ("<([{".includes(char)) level += 1;
    else if (">)]}".includes(char)) level -= 1;
    if (char === "," && level === 0) (fields.push(current), (current = ""));
    else current += char;
  }
  if (current.trim()) fields.push(current);
  return fields
    .map((field) => field.trim().match(/^(?:pub(?:\([^)]*\))?\s+)?(?:r#)?(\w+)\s*:\s*([\s\S]+)$/))
    .filter(Boolean)
    .map((match) => ({ name: match[1], type: match[2].replace(/\s+/g, "") }));
}

function rustFnErrors(root, names) {
  const errors = [];
  for (const file of rustFiles(root, REMOTE_SRC)) {
    const text = rustSource(root, file);
    for (const name of names) {
      if (new RegExp(`\\bfn\\s+${name}\\b`).test(text)) {
        errors.push(`${file}: defines ${name} again; ${REMEDY}.`);
      }
    }
  }
  return errors;
}

function rustFieldErrors(root, file, struct, { absent = [], types = [] }) {
  const fields = structFields(root, file, struct);
  if (!fields) return [`${file}: struct ${struct} not found; ${REMEDY}.`];
  const errors = absent
    .filter((name) => fields.some((field) => field.name === name))
    .map((name) => `${file}: struct ${struct} declares the field ${name} again; ${REMEDY}.`);
  for (const type of types) {
    if (!fields.some((field) => field.type === type || field.type.startsWith(`${type}<`))) {
      errors.push(`${file}: struct ${struct} has no field of type ${type}; ${REMEDY}.`);
    }
  }
  return errors;
}

function rustCallErrors(root, calls) {
  const text = rustFiles(root, REMOTE_SRC)
    .map((file) => rustSource(root, file).replace(/\s+/g, ""))
    .join("\n");
  return calls
    .filter((call) => !text.includes(call.replace(/\s+/g, "")))
    .map((call) => `${REMOTE_SRC}: does not call ${call}; ${REMEDY}.`);
}

function sourceFiles(root, dir) {
  if (!existsSync(path.join(root, dir))) return [];
  return readdirSync(path.join(root, dir), { recursive: true })
    .map((entry) => `${dir}/${entry.split(path.sep).join("/")}`)
    .filter((file) => /\.(tsx?|rs)$/.test(file) && !file.includes("/node_modules/"));
}

function questionTextErrors(root) {
  return ["apps/desktop/src", REMOTE_SRC]
    .flatMap((dir) => sourceFiles(root, dir))
    .filter((file) => {
      const text = readFileSync(path.join(root, file), "utf8");
      return QUESTION_TEXTS.some((question) => text.includes(question));
    })
    .map((file) => `${file}: writes the text of a question of the core again; ${REMEDY}.`);
}

// Per file, so that one caller of a name does not stand in for another.
function phoneActionCallErrors(root) {
  return Object.entries(PHONE_ACTION_CALLS).flatMap(([file, names]) => {
    if (!existsSync(path.join(root, file))) return [`${file}: not found; ${REMEDY}.`];
    const text = rustSource(root, file);
    return names
      .filter((name) => !new RegExp(`\\b${name}\\s*\\(`).test(text))
      .map((name) => `${file}: does not call ${name}(; ${REMEDY}.`);
  });
}

function rustWindowStoreErrors(root) {
  const fields = structFields(root, WINDOW_CLIENT, "DesktopClient");
  if (!fields) return [`${WINDOW_CLIENT}: struct DesktopClient not found; ${REMEDY}.`];
  return fields
    .filter((field) => /\bTranscript\b/.test(field.type))
    .map(
      (field) =>
        `${WINDOW_CLIENT}: struct DesktopClient stores a transcript in the field ${field.name}; the window keeps its own rows.`,
    );
}

// The place of each character of `text` in the nesting of brackets; a bracket is outside itself.
function bracketDepths(text) {
  const depths = [];
  let depth = 0;
  for (const char of text) {
    if ("})]".includes(char)) depth -= 1;
    depths.push(depth);
    if ("{([".includes(char)) depth += 1;
  }
  return depths;
}

// The place of the bracket that closes the one at `open`.
function closingPlace(depths, open) {
  return depths.findIndex((depth, place) => place > open && depth === depths[open]);
}

const PICKS_A_VIEW = /\bThreadIndicatorView::|\bMark::/;

// A body that is one call of another mark function and nothing else.
function delegates(body, others) {
  const call = body.match(/^(\w+)\s*\(/);
  if (!call || !others.includes(call[1])) return false;
  if (closingPlace(bracketDepths(body), call[0].length - 1) !== body.length - 1) return false;
  return !/\b(?:return|if|match)\b/.test(body) && !PICKS_A_VIEW.test(body);
}

// A body that builds facts and then only maps the shared result to a view, arm by arm.
function mapsSharedMark(body) {
  const depths = bracketDepths(body);
  const last = [...body.matchAll(/\bmatch\b/g)].filter((found) => depths[found.index] === 0).pop();
  if (!last) return false;
  const open = [...body].findIndex(
    (char, place) => place > last.index && char === "{" && depths[place] === 0,
  );
  if (open < 0 || closingPlace(depths, open) !== body.length - 1) return false;
  const head = body.slice(0, last.index);
  if (/\breturn\b/.test(head) || PICKS_A_VIEW.test(head)) return false;
  const bound = [...head.matchAll(/\blet\s+(\w+)\s*=\s*thread_mark\s*\(/g)];
  if (bound.length !== 1) return false;
  const scrutinee = body.slice(last.index + "match".length, open);
  if (!new RegExp(`\\b${bound[0][1]}\\b|\\bthread_mark\\(`).test(scrutinee)) return false;
  const arms = [];
  let from = open + 1;
  for (let place = open + 1; place < body.length; place += 1) {
    const ends = place === body.length - 1;
    if (ends || (body[place] === "," && depths[place] === 1)) {
      arms.push(body.slice(from, place).trim());
      from = place + 1;
    }
  }
  return arms.filter(Boolean).every((arm) => {
    const mapped = arm.match(/^([\s\S]*?)=>\s*ThreadIndicatorView::\w+$/);
    return mapped !== null && !/\bif\b/.test(mapped[1]);
  });
}

// A phone function that gives a mark only maps the shared result, or calls one that does.
function rustMarkOrderErrors(root) {
  const errors = [];
  const marks = [];
  let mapping = 0;
  for (const file of rustFiles(root, REMOTE_SRC)) {
    const text = rustSource(root, file);
    const found = [
      ...text.matchAll(/\bfn\s+(\w+)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*->\s*ThreadIndicatorView\s*\{/g),
    ];
    for (const match of found) {
      const open = match.index + match[0].length - 1;
      let depth = 0;
      let end = open;
      for (; end < text.length; end += 1) {
        if (text[end] === "{") depth += 1;
        else if (text[end] === "}" && --depth === 0) break;
      }
      const body = text.slice(open + 1, end).trim();
      const others = found.map((other) => other[1]).filter((name) => name !== match[1]);
      marks.push({ file, name: match[1] });
      if (mapsSharedMark(body)) mapping += 1;
      else if (!delegates(body, others)) {
        errors.push(
          `${file}: ${match[1]} must only map the shared thread_mark result to a view; ${REMEDY}.`,
        );
      }
    }
  }
  if (mapping === 0) {
    errors.push(
      ...marks.map(
        ({ file, name }) => `${file}: ${name} does not call the shared thread_mark; ${REMEDY}.`,
      ),
    );
    if (!marks.length)
      errors.push(`${REMOTE_SRC}: does not call the shared thread_mark; ${REMEDY}.`);
  }
  return errors;
}

// ---------------------------------------------------------------- areas

const areas = {
  transcript: (root) => [
    ...rustFnErrors(root, ["apply_transcript", "apply_page", "older_request"]),
    ...rustFieldErrors(root, `${REMOTE_SRC}/mirror.rs`, "Mirror", {
      absent: ["entries", "start", "older_in_flight"],
      types: ["Transcript<Row>"],
    }),
    ...rustWindowStoreErrors(root),
    ...tsAbsentErrors(root, APP_STATE, ["resendRequested"]),
    ...listenerCallErrors(root, APP_STATE, "onSelectedTranscriptChanged", "transcriptPayload"),
    ...wrapperErrors(root, DESKTOP_STATE, "applySelectedTranscriptPatch", "applyTranscriptPatch"),
  ],
  drafts: (root) => [
    ...tsAbsentErrors(root, DRAFT_HOOK, [
      "localEditGenerationRef",
      "acknowledgedLocalEditGenerationRef",
      "handledComposerSyncNonceRef",
      "hydratedComposerSessionKeyRef",
      "pendingComposerDraftRef",
    ]),
    ...tsCallErrors(root, DRAFT_HOOK, [
      "draftSelect",
      "draftHostSnapshot",
      "draftEdit",
      "draftTimerFired",
      "draftSaveDone",
      "draftFlush",
      "draftClearForSubmit",
    ]),
    ...wrapperErrors(root, DRAFT_HOOK, "shouldAdoptComposerSnapshot"),
    ...rustFieldErrors(root, `${REMOTE_SRC}/app.rs`, "Model", { types: ["Drafts"] }),
    ...rustCallErrors(root, [".drafts.edit(", ".drafts.clear(", ".drafts.keep_recent("]),
  ],
  outgoing: (root) => [
    ...tsAbsentErrors(root, COMPOSER_HOOK, [
      "sendSeqRef",
      "rollbackRef",
      "restoreSentText",
      "sendReleases",
      "submittedAttachmentIds",
      "setSubmittedAttachmentIds",
      "windowError",
      "setWindowError",
    ]),
    ...tsCallErrors(root, COMPOSER_HOOK, [
      "sendBegin",
      "sendSettled",
      "threadStatus",
      "hiddenAttachmentIds",
      "composerSelect",
      "composerError",
      "showComposerError",
      "clearComposerError",
    ]),
    ...rustFieldErrors(root, `${REMOTE_SRC}/app.rs`, "Model", {
      absent: ["composer_error", "composer_fill", "fill_counter"],
      types: ["Outgoing", "Composer"],
    }),
    ...rustCallErrors(root, [
      ".outgoing.begin(",
      ".outgoing.settle(",
      ".composer.set_error(",
      ".composer.fill(",
    ]),
  ],
};

areas["thread-list"] = (root) => [
  ...threadListWrapperErrors(root),
  ...tsAbsentErrors(root, `${CONTRACTS}/thread-groups.ts`, ["THREAD_HISTORY_PREVIEW_LIMIT"]),
  ...rustMarkOrderErrors(root),
  ...rustFnErrors(root, ["quiet_indicator", "pill_indicator"]),
  ...rustCallErrors(root, [
    "thread_mark(",
    "has_top_row(",
    "folder_activity(",
    "is_finished_stage(",
  ]),
];

areas["thread-actions"] = (root) => [
  ...threadActionWrapperErrors(root),
  ...threadActionCallErrors(root),
  ...tsCallErrors(root, COMPOSER_HOOK, ["stopBegin"]),
  ...questionTextErrors(root),
  ...phoneActionCallErrors(root),
];

// ---------------------------------------------------------------- ratchet

const DECISION_OPERATORS = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);
const STATE_HOOKS = new Set(["useState", "useReducer", "useRef"]);
const COMPARISONS = new Set([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

export function countLogic(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kindOf(file));
  const isHookAccess = (node) =>
    ts.isPropertyAccessExpression(node) && STATE_HOOKS.has(node.name.text);
  // Local names the file binds to a state hook: imports from react, destructuring, and aliases.
  const hooks = new Set();
  const bind = (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "react" &&
      node.importClause?.namedBindings &&
      ts.isNamedImports(node.importClause.namedBindings)
    ) {
      for (const element of node.importClause.namedBindings.elements) {
        if (STATE_HOOKS.has((element.propertyName ?? element.name).text))
          hooks.add(element.name.text);
      }
    } else if (
      ts.isBindingElement(node) &&
      ts.isIdentifier(node.name) &&
      ts.isObjectBindingPattern(node.parent) &&
      STATE_HOOKS.has((node.propertyName ?? node.name).getText(source))
    ) {
      hooks.add(node.name.text);
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      (isHookAccess(node.initializer) ||
        (ts.isIdentifier(node.initializer) && hooks.has(node.initializer.text)))
    ) {
      hooks.add(node.name.text);
    }
    ts.forEachChild(node, bind);
  };
  bind(source);
  let decisions = 0;
  let state = 0;
  let compares = 0;
  const visit = (node) => {
    if (
      ts.isIfStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isConditionalExpression(node) ||
      ts.isForStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCatchClause(node) ||
      (ts.isBinaryExpression(node) && DECISION_OPERATORS.has(node.operatorToken.kind))
    ) {
      decisions += 1;
    }
    if (ts.isBinaryExpression(node) && COMPARISONS.has(node.operatorToken.kind)) compares += 1;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (
        (ts.isIdentifier(callee) && (STATE_HOOKS.has(callee.text) || hooks.has(callee.text))) ||
        isHookAccess(callee)
      ) {
        state += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { decisions, state, compares };
}

// The files outside apps/desktop/src that the rules moved out of or through.
const COMPARE_FILES = [...THREAD_LIST_FILES, ACTION_FACTS];

function guardedFiles(root) {
  const files = [];
  const walk = (folder) => {
    for (const entry of readdirSync(path.join(root, folder))) {
      const relative = `${folder}/${entry}`;
      if (statSync(path.join(root, relative)).isDirectory()) {
        if (entry !== "node_modules") walk(relative);
      } else if (/\.tsx?$/.test(entry)) files.push(relative);
    }
  };
  if (existsSync(path.join(root, "apps/desktop/src"))) walk("apps/desktop/src");
  for (const file of [FACADE, ...COMPARE_FILES]) {
    if (existsSync(path.join(root, file))) files.push(file);
  }
  return files.sort();
}

export function currentCounts(root) {
  return Object.fromEntries(
    guardedFiles(root).map((file) => {
      const counts = countLogic(readFileSync(path.join(root, file), "utf8"), file);
      // Only the moved files must not compare again.
      if (!COMPARE_FILES.includes(file)) delete counts.compares;
      return [file, counts];
    }),
  );
}

export function writeRatchet(root) {
  const baseline = { version: 1, files: currentCounts(root) };
  writeFileSync(path.join(root, RATCHET_FILE), `${JSON.stringify(baseline, null, 2)}\n`);
}

function ratchetErrors(root, only) {
  const baselinePath = path.join(root, RATCHET_FILE);
  if (!existsSync(baselinePath))
    return [`${RATCHET_FILE} is missing; run this guard with --write once.`];
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8")).files ?? {};
  const counts = currentCounts(root);
  const errors = [];
  const wanted = (file) => !only || only.includes(file);
  for (const [file, now] of Object.entries(counts)) {
    if (!wanted(file)) continue;
    const before = baseline[file];
    if (!before) {
      errors.push(`${file}: has no entry in ${RATCHET_FILE}; ${REMEDY}.`);
    } else if (
      before.decisions !== now.decisions ||
      before.state !== now.state ||
      before.compares !== now.compares
    ) {
      errors.push(
        `${file}: decisions ${before.decisions} -> ${now.decisions}, React state hooks ${before.state} -> ${now.state}, comparisons ${before.compares} -> ${now.compares}; ${REMEDY}. A count that went down is lowered in ${RATCHET_FILE} with --write.`,
      );
    }
  }
  for (const file of Object.keys(baseline)) {
    if (wanted(file) && !(file in counts))
      errors.push(
        `${file}: is in ${RATCHET_FILE} but does not exist; remove the entry; ${REMEDY}.`,
      );
  }
  return errors;
}

// ---------------------------------------------------------------- entry

export function checkClientCoreOwner(root, { area } = {}) {
  const areaFiles = {
    transcript: [APP_STATE, FACADE],
    drafts: [DRAFT_HOOK, FACADE],
    outgoing: [COMPOSER_HOOK, FACADE],
    "thread-list": [...THREAD_LIST_FILES, FACADE],
    "thread-actions": [...THREAD_ACTION_FILES, FACADE],
  };
  const runs = {
    crates: crateErrors,
    ...Object.fromEntries(
      Object.entries(areas).map(([name, run]) => [
        name,
        (r) => [...run(r), ...(area ? ratchetErrors(r, areaFiles[name]) : [])],
      ]),
    ),
    ratchet: (r) => ratchetErrors(r),
  };
  if (area && !runs[area]) throw new Error(`Unknown area ${area}.`);
  return (area ? [area] : Object.keys(runs)).flatMap((name) => runs[name](root));
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const root = process.cwd();
  if (process.argv.includes("--write")) {
    writeRatchet(root);
    console.log(`Wrote ${RATCHET_FILE}.`);
  } else {
    const flag = process.argv.indexOf("--area");
    const errors = checkClientCoreOwner(root, {
      area: flag >= 0 ? process.argv[flag + 1] : undefined,
    });
    if (errors.length) {
      console.error(errors.join("\n"));
      process.exitCode = 1;
    } else console.log("Client core ownership passed.");
  }
}
