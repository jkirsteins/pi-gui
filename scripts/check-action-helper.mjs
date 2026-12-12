import ts from "typescript";
import { resolve } from "node:path";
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
  // Every key a key expression can take, or undefined when one of them is not a literal.
  const literalKeys = (expression) => {
    const type = checker.getTypeAtLocation(expression);
    const parts = type.isUnion() ? type.types : [type];
    if (!parts.every((t) => t.isStringLiteral() || t.isNumberLiteral())) return undefined;
    return parts.map((t) => String(t.value));
  };
  const nameKeys = (name) => {
    if (
      ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNumericLiteral(name) ||
      ts.isNoSubstitutionTemplateLiteral(name)
    )
      return [name.text];
    if (ts.isComputedPropertyName(name)) return literalKeys(name.expression);
    return [];
  };
  const nameText = (name) => {
    const keys = nameKeys(name);
    return keys?.length === 1 ? keys[0] : undefined;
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
  // The state methods the keys name on a value of this type; with unresolved keys, all of them.
  const stateMethodsNamed = (type, keys) => {
    const target = checker.getApparentType(checker.getNonNullableType(type));
    const props =
      keys === undefined
        ? checker.getPropertiesOfType(target)
        : keys.flatMap((key) => {
            const p = checker.getPropertyOfType(target, key);
            return p ? [p] : [];
          });
    return props.flatMap((p) =>
      (p.declarations ?? []).flatMap((d) => (stateMembers.has(d) ? [stateMembers.get(d)] : [])),
    );
  };
  const usedMethods = (node) => {
    if (ts.isPropertyAccessExpression(node))
      return ts.isPrivateIdentifier(node.name)
        ? []
        : stateMethodsNamed(checker.getTypeAtLocation(node.expression), [node.name.text]);
    if (ts.isElementAccessExpression(node))
      return stateMethodsNamed(
        checker.getTypeAtLocation(node.expression),
        literalKeys(node.argumentExpression),
      );
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      if (node.dotDotDotToken) return [];
      return stateMethodsNamed(
        checker.getTypeAtLocation(node.parent),
        nameKeys(node.propertyName ?? node.name),
      );
    }
    if (
      (ts.isShorthandPropertyAssignment(node) || ts.isPropertyAssignment(node)) &&
      ts.isObjectLiteralExpression(node.parent) &&
      isAssignmentPattern(node.parent)
    )
      return stateMethodsNamed(
        checker.getTypeOfAssignmentPattern(node.parent),
        nameKeys(node.name),
      );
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
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const argument = node.arguments[0];
        if (!argument || !ts.isStringLiteralLike(argument)) {
          throw new Error(
            `${rel}:${sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1}: a dynamic import needs a string literal, so the guard can resolve it`,
          );
        }
      }
      const specifier =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
            ? node.arguments[0]
            : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)
              ? node.argument.literal
              : ts.isImportEqualsDeclaration(node) &&
                  ts.isExternalModuleReference(node.moduleReference)
                ? node.moduleReference.expression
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
        const methods = [
          ...new Set(
            usedMethods(node).filter(
              (method) =>
                method !== "getState" &&
                !(method === "updateComposerDraft" && rel === DRAFT_SYNC_FILE),
            ),
          ),
        ].sort();
        if (methods.length > 0 && !inRunPosition(node)) {
          errors.push(
            `${rel}:${sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${methods.join("|")}`,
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
