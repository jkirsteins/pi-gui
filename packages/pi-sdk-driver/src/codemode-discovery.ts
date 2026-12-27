import { DISCOVERY_GLOBALS } from "@earendil-works/pi-codemode/discovery";

const CALL = new RegExp(`(?<![\\w$.])(?:${DISCOVERY_GLOBALS.join("|")})\\s*\\(`);
// A `/` divides after an operand (a name, number, `)`, `]` or `}`) and starts a regex literal elsewhere,
// also after a keyword such as `return`.
const ENDS_OPERAND = /(?:[\w$)\]}])$/;
const KEYWORD_BEFORE_REGEX =
  /(?<![\w$.])(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

/** Whether a codemode script calls one of pi's discovery globals in its code, not in a string, comment or regex. */
export function callsDiscoveryGlobal(source: string): boolean {
  return CALL.test(codeOnly(source));
}

function codeOnly(source: string): string {
  let out = "";
  let i = 0;
  const braces: number[] = [];
  const divides = () => {
    const before = out.trimEnd();
    return ENDS_OPERAND.test(before) && !KEYWORD_BEFORE_REGEX.test(before);
  };
  while (i < source.length) {
    const c = source[i]!;
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? source.length : end;
      out += " ";
    } else if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
      out += " ";
    } else if (c === '"' || c === "'") {
      i = skipQuoted(source, i, c);
      out += " 0 ";
    } else if (c === "`") {
      i = skipTemplate(source, i + 1, braces);
      out += " 0 ";
    } else if (c === "/" && !divides()) {
      i = skipRegex(source, i + 1);
      out += " 0 ";
    } else if (c === "}" && braces.length > 0 && braces.at(-1) === 0) {
      braces.pop();
      i = skipTemplate(source, i + 1, braces);
      out += " 0 ";
    } else {
      if (braces.length > 0 && c === "{") braces[braces.length - 1]! += 1;
      if (braces.length > 0 && c === "}") braces[braces.length - 1]! -= 1;
      out += c;
      i += 1;
    }
  }
  return out;
}

function skipQuoted(source: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < source.length && source[i] !== quote && source[i] !== "\n")
    i += source[i] === "\\" ? 2 : 1;
  return i + 1;
}

// Skips template text up to the closing backtick, or up to a `${`, which opens code again.
function skipTemplate(source: string, start: number, braces: number[]): number {
  let i = start;
  while (i < source.length) {
    if (source[i] === "\\") i += 2;
    else if (source[i] === "`") return i + 1;
    else if (source[i] === "$" && source[i + 1] === "{") {
      braces.push(0);
      return i + 2;
    } else i += 1;
  }
  return i;
}

function skipRegex(source: string, start: number): number {
  let i = start;
  let inClass = false;
  while (i < source.length && source[i] !== "\n") {
    const c = source[i]!;
    if (c === "\\") i += 2;
    else {
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) break;
      i += 1;
    }
  }
  i += 1;
  while (i < source.length && /\w/.test(source[i]!)) i += 1;
  return i;
}
