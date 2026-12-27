import assert from "node:assert/strict";
import test from "node:test";
import { callsDiscoveryGlobal } from "../dist/codemode-discovery.js";

await test("a script calls a discovery global only in its code, not in strings, comments or regex literals", () => {
  const cases: [string, boolean][] = [
    ['return await api({query:"echo"});', true],
    ['return await searchTools("echo");', true],
    ["const r = await describeNamespace('x'); return r", true],
    ["return await describeTool ('github.get_me')", true],
    ["// @options: {\"timeout_ms\": 1000}\nreturn await searchTools('x')", true],
    ['return await tools.read({path:"docs/api/README.md"});', false],
    ["return await tools.read({path:'docs/searchTools(x).md'});", false],
    ["// api(x)\nreturn await tools.read({})", false],
    ["/* searchTools( */ return 1", false],
    ["return `see api(${x}) here`", false],
    ["return `${await api({query:'x'})}`", true],
    ["return `a ${ {k: 1}.k } api(`", false],
    ["return `a ${`b ${api({})}`}`", true],
    ["return await tools.api({})", false],
    ["const re = /api\\(/g; return re.test(s)", false],
    ["const re = /[/]api(/; return 1", false],
    ["const x = a / b; return await api({query: 'y'})", true],
    ["const s = 'it\\'s api('; return s", false],
    ["return /api\\(/.test(s)", false],
    ["if (await /searchTools(/.test(s)) return 1", false],
    ["const n = total / 2; return await searchTools('x')", true],
    ["const n = (a) / 2 / api; return n", false],
    ["const myapi = 1; return myapi(2)", false],
    ["const searchToolsResult = 1; return searchToolsResult", false],
  ];
  for (const [code, expected] of cases) {
    assert.equal(callsDiscoveryGlobal(code), expected, code);
  }
});
