import { resolve } from "node:path";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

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

export function actionHelperBypasses(root) {
  root = path.resolve(root);
  const { program, checker, stateMembers } = loadProgram(root);

  const isRequestLiteral = (literal) => {
    const type = checker.getContextualType(literal);
    return (type?.aliasSymbol ?? type?.symbol)?.name === "StateActionRequest";
  };
  const inRunPosition = (node) => {
    for (let current = node.parent; current; current = current.parent) {
      if (!ts.isFunctionLike(current)) continue;
      const holder = current.parent;
      if (
        ts.isPropertyAssignment(holder) &&
        holder.initializer === current &&
        holder.name.getText() === "run" &&
        isRequestLiteral(holder.parent)
      ) {
        return true;
      }
      if (
        ts.isMethodDeclaration(current) &&
        current.name.getText() === "run" &&
        ts.isObjectLiteralExpression(holder) &&
        isRequestLiteral(holder)
      ) {
        return true;
      }
    }
    return false;
  };

  const errors = [];
  for (const sourceFile of program.getSourceFiles()) {
    const rel = path.relative(root, sourceFile.fileName).split(path.sep).join("/");
    if (!rel.startsWith("apps/desktop/src/") || rel.startsWith(HELPER_DIR)) continue;
    for (const statement of sourceFile.statements) {
      if (
        (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
        statement.moduleSpecifier &&
        !checker.getSymbolAtLocation(statement.moduleSpecifier)
      ) {
        throw new Error(
          `${rel}: import ${statement.moduleSpecifier.getText()} does not resolve; build the shared packages first (pnpm build:shared)`,
        );
      }
    }
    const visit = (node) => {
      const nameNode = ts.isPropertyAccessExpression(node)
        ? node.name
        : ts.isElementAccessExpression(node)
          ? node.argumentExpression
          : ts.isBindingElement(node)
            ? (node.propertyName ?? node.name)
            : undefined;
      if (nameNode) {
        const declaration = checker
          .getSymbolAtLocation(nameNode)
          ?.declarations?.find((d) => stateMembers.has(d));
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
