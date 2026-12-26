import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { launchDesktop, makeUserDataDir, makeWorkspace } from "../helpers/electron-app";

// The keys of the piApp object in preload.ts: those always present, and those a spread adds on a condition.
function preloadKeys(): { readonly always: string[]; readonly optional: string[] } {
  const file = join(__dirname, "../../electron/preload.ts");
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const always: string[] = [];
  const optional: string[] = [];
  const nameOf = (name: ts.PropertyName): string =>
    name.getText(source).replace(/^["']|["']$/g, "");
  const collect = (literal: ts.ObjectLiteralExpression, into: string[]) => {
    for (const property of literal.properties) {
      if (ts.isSpreadAssignment(property)) {
        const found: ts.ObjectLiteralExpression[] = [];
        const find = (node: ts.Node) => {
          if (ts.isObjectLiteralExpression(node)) found.push(node);
          else ts.forEachChild(node, find);
        };
        find(property.expression);
        for (const inner of found) collect(inner, optional);
      } else if (property.name) {
        into.push(nameOf(property.name));
      }
    }
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source) === "contextBridge.exposeInMainWorld" &&
      node.arguments[0]?.getText(source) === '"piApp"' &&
      node.arguments[1]
    ) {
      let literal: ts.Expression = node.arguments[1];
      while (ts.isSatisfiesExpression(literal) || ts.isAsExpression(literal))
        literal = literal.expression;
      if (ts.isObjectLiteralExpression(literal)) collect(literal, always);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { always, optional };
}

test("the window compiles the shared core at start", async () => {
  const workspacePath = await makeWorkspace("client-core");
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    await harness.electronApp.context().addInitScript(() => {
      const record = (module: WebAssembly.Module) => {
        const target = globalThis as unknown as { __wasmExports?: string[][] };
        (target.__wasmExports ??= []).push(WebAssembly.Module.exports(module).map((e) => e.name));
        return module;
      };
      const NativeModule = WebAssembly.Module;
      WebAssembly.Module = new Proxy(NativeModule, {
        construct(target, args) {
          return record(Reflect.construct(target, args) as WebAssembly.Module);
        },
      });
      for (const name of ["compile", "instantiate", "instantiateStreaming"] as const) {
        const original = WebAssembly[name] as (...args: unknown[]) => Promise<unknown>;
        (WebAssembly as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
          const result = await original.apply(WebAssembly, args);
          const compiled =
            result instanceof WebAssembly.Module
              ? result
              : (result as { module?: WebAssembly.Module }).module;
          if (compiled) record(compiled);
          return result;
        };
      }
    });
    const page = await harness.firstWindow();
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.reload();
    await page.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
      timeout: 15_000,
    });

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const seen = (globalThis as unknown as { __wasmExports?: string[][] }).__wasmExports;
            return (seen ?? []).some((names) => names.includes("clientcore_new"));
          }),
        { timeout: 10_000 },
      )
      .toBe(true);
    expect(requests.filter((url) => url.split(/[?#]/, 1)[0]!.endsWith(".wasm"))).toEqual([]);
    expect(
      await page.evaluate(() => [
        typeof (globalThis as { require?: unknown }).require,
        typeof (globalThis as { process?: unknown }).process,
      ]),
    ).toEqual(["undefined", "undefined"]);
    const { always, optional } = preloadKeys();
    const keys = await page.evaluate(() => Object.keys(window.piApp ?? {}));
    expect(keys.filter((key) => !optional.includes(key)).sort()).toEqual([...always].sort());
    expect(keys.every((key) => always.includes(key) || optional.includes(key))).toBe(true);
  } finally {
    await harness.close();
  }
});
