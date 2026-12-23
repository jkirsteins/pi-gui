// Prints, as JSON, the names of the node:test tests that a test file registers, without running them.
import { register } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const recorder = `const names = (globalThis.__registeredTests ??= []);
export default function test(name) { if (typeof name === "string") names.push(name); }`;
const hooks = `export async function resolve(specifier, context, next) {
  if (specifier === "node:test") return { url: "data:text/javascript," + encodeURIComponent(${JSON.stringify(recorder)}), shortCircuit: true };
  return next(specifier, context);
}`;
register("data:text/javascript," + encodeURIComponent(hooks));
await import(pathToFileURL(path.resolve(process.argv[2])).href);
process.stdout.write(JSON.stringify(globalThis.__registeredTests ?? []) + "\n");
process.exit(0);
