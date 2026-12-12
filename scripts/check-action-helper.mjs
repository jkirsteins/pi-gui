import { resolve } from "node:path";
import ts from "typescript";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HELPER_DIR = "apps/desktop/src/app/actions/";
const DRAFT_SYNC_FILE = "apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts";

function loadProgram(root) {
  const configPath = path.join(root, "apps/desktop/tsconfig.json");
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath));
  if (parsed.errors.length) {
    throw new Error(ts.flattenDiagnosticMessageText(parsed.errors[0].messageText, "\n"));
  }
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const ipc = program.getSourceFile(path.join(root, "apps/desktop/contracts/ipc.ts"));
  const api = ipc?.statements.find(
    (s) => ts.isInterfaceDeclaration(s) && s.name.text === "PiDesktopApi",
  );
  if (!api) throw new Error("PiDesktopApi not found in apps/desktop/contracts/ipc.ts");
  const stateMembers = new Map();
  for (const member of api.members) {
    const signature = checker.getTypeAtLocation(member).getCallSignatures()[0];
    if (
      signature &&
      checker.typeToString(checker.getReturnTypeOfSignature(signature)) ===
        "Promise<DesktopAppState>"
    ) {
      stateMembers.set(member, member.name.getText());
    }
  }
  return { program, checker, stateMembers };
}

export function stateMethodNames(root) {
  return [...loadProgram(path.resolve(root)).stateMembers.values()];
}

const HELPER_FILE = "apps/desktop/src/app/actions/use-desktop-actions.ts";
function unwrapOuter(node) {
  while (
    node.parent &&
    (ts.isParenthesizedExpression(node.parent) ||
      ts.isAsExpression(node.parent) ||
      ts.isSatisfiesExpression(node.parent) ||
      ts.isTypeAssertionExpression(node.parent) ||
      ts.isNonNullExpression(node.parent))
  )
    node = node.parent;
  return node;
}
export function actionHelperBypasses(root) {
  root = path.resolve(root);
  const { program, checker, stateMembers } = loadProgram(root);
  const helperFile = program.getSourceFile(path.join(root, HELPER_FILE));
  const requestDecl = helperFile?.statements.find(
    (s) =>
      (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) &&
      s.name.text === "StateActionRequest",
  );
  if (!requestDecl) throw new Error(`StateActionRequest not found in ${HELPER_FILE}`);
  const literalKeys = (expression) => {
    const type = checker.getTypeAtLocation(expression);
    return (type.isUnion() ? type.types : [type]).flatMap((t) =>
      t.isStringLiteral() || t.isNumberLiteral() ? [String(t.value)] : [],
    );
  };
  const nameText = (name) => {
    if (
      ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNumericLiteral(name) ||
      ts.isNoSubstitutionTemplateLiteral(name)
    )
      return name.text;
    if (ts.isComputedPropertyName(name)) {
      const keys = literalKeys(name.expression);
      return keys.length === 1 ? keys[0] : undefined;
    }
    return undefined;
  };
  const isRequestLiteral = (literal) => {
    const type = checker.getContextualType(literal);
    const symbol =
      type &&
      (checker.getNonNullableType(type).aliasSymbol ?? checker.getNonNullableType(type).symbol);
    return Boolean(symbol?.declarations?.includes(requestDecl));
  };
  const inRunPosition = (node) => {
    for (let current = node.parent; current; current = current.parent) {
      if (!ts.isFunctionLike(current)) continue;
      if (ts.isMethodDeclaration(current)) {
        if (
          nameText(current.name) === "run" &&
          ts.isObjectLiteralExpression(current.parent) &&
          isRequestLiteral(current.parent)
        )
          return true;
        continue;
      }
      const outer = unwrapOuter(current);
      const holder = outer.parent;
      if (
        holder &&
        ts.isPropertyAssignment(holder) &&
        holder.initializer === outer &&
        nameText(holder.name) === "run" &&
        isRequestLiteral(holder.parent)
      )
        return true;
    }
    return false;
  };
  const propertiesOf = (receiver, keys) => {
    const type = checker.getNonNullableType(checker.getTypeAtLocation(receiver));
    return keys.flatMap((key) => {
      const p = checker.getPropertyOfType(checker.getApparentType(type), key);
      return p ? [p] : [];
    });
  };
  const usedSymbols = (node) => {
    if (ts.isPropertyAccessExpression(node)) return [checker.getSymbolAtLocation(node.name)];
    if (ts.isElementAccessExpression(node))
      return propertiesOf(node.expression, literalKeys(node.argumentExpression));
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const name = node.propertyName ?? node.name;
      if (ts.isComputedPropertyName(name))
        return propertiesOf(node.parent, literalKeys(name.expression));
      return [checker.getSymbolAtLocation(name)];
    }
    if (ts.isShorthandPropertyAssignment(node) || ts.isPropertyAssignment(node)) {
      const literal = node.parent;
      if (!ts.isObjectLiteralExpression(literal) || !isAssignmentPattern(literal)) return [];
      const name = ts.isShorthandPropertyAssignment(node) ? node.name : node.name;
      if (ts.isIdentifier(name)) return [checker.getPropertySymbolOfDestructuringAssignment(name)];
      if (ts.isComputedPropertyName(name)) return [];
      return [];
    }
    return [];
  };
  const isAssignmentPattern = (literal) => {
    let node = literal;
    while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
    const parent = node.parent;
    if (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      parent.left === node
    )
      return true;
    if ((ts.isForOfStatement(parent) || ts.isForInStatement(parent)) && parent.initializer === node)
      return true;
    if (ts.isPropertyAssignment(parent) && ts.isObjectLiteralExpression(parent.parent))
      return isAssignmentPattern(parent.parent);
    if (ts.isArrayLiteralExpression(parent)) return isAssignmentPattern(parent);
    return false;
  };
  const errors = [];
  for (const sourceFile of program.getSourceFiles()) {
    const rel = path.relative(root, sourceFile.fileName).split(path.sep).join("/");
    if (!rel.startsWith("apps/desktop/src/")) continue;
    const scanUses = !rel.startsWith(HELPER_DIR);
    const visit = (node) => {
      const specifier =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
            ? node.arguments[0]
            : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)
              ? node.argument.literal
              : undefined;
      if (
        specifier &&
        ts.isStringLiteralLike(specifier) &&
        !checker.getSymbolAtLocation(specifier)
      ) {
        throw new Error(
          `${rel}: import ${specifier.getText()} does not resolve; build the shared packages first (pnpm build:shared)`,
        );
      }
      if (scanUses) {
        const declaration = usedSymbols(node)
          .flatMap((s) => s?.declarations ?? [])
          .find((d) => stateMembers.has(d));
        const method = declaration && stateMembers.get(declaration);
        if (
          method &&
          method !== "getState" &&
          !(method === "updateComposerDraft" && rel === DRAFT_SYNC_FILE) &&
          !inRunPosition(node)
        ) {
          errors.push(
            `${rel}:${sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${method}`,
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = actionHelperBypasses(process.cwd());
  if (errors.length) {
    console.error(
      `Renderer calls main for app state outside the action helper:\n${errors.join("\n")}`,
    );
    process.exitCode = 1;
  } else console.log("Action helper guard passed.");
}
