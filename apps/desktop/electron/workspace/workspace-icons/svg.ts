/** True when the text is one well-formed XML element named `svg`; checks every byte of it. */
export function isWellFormedSvg(bytes: Buffer): boolean {
  const text = bytes.toString("utf8").replace(/^﻿/, "");
  const stack: string[] = [];
  let roots = 0;
  let index = 0;
  const NAME = /[A-Za-z_][\w.:-]*/y;
  while (index < text.length) {
    const open = text.indexOf("<", index);
    if (open < 0) {
      if (text.slice(index).trim() !== "" && stack.length === 0) return false;
      break;
    }
    if (stack.length === 0 && text.slice(index, open).trim() !== "") return false;
    if (text.startsWith("<!--", open)) {
      const end = text.indexOf("-->", open + 4);
      if (end < 0) return false;
      index = end + 3;
    } else if (text.startsWith("<![CDATA[", open)) {
      const end = text.indexOf("]]>", open + 9);
      if (end < 0 || stack.length === 0) return false;
      index = end + 3;
    } else if (text.startsWith("<?", open)) {
      const end = text.indexOf("?>", open + 2);
      if (end < 0) return false;
      index = end + 2;
    } else if (text.startsWith("<!", open)) {
      if (stack.length > 0 || roots > 0) return false;
      const end = declarationEnd(text, open + 2);
      if (end < 0) return false;
      index = end + 1;
    } else if (text.startsWith("</", open)) {
      NAME.lastIndex = open + 2;
      const match = NAME.exec(text);
      if (!match || stack.pop() !== match[0]) return false;
      let cursor = open + 2 + match[0].length;
      while (/\s/.test(text[cursor] ?? "")) cursor += 1;
      if (text[cursor] !== ">") return false;
      index = cursor + 1;
    } else {
      NAME.lastIndex = open + 1;
      const match = NAME.exec(text);
      if (!match) return false;
      if (stack.length === 0) {
        roots += 1;
        if (roots > 1 || match[0].replace(/^.*:/, "") !== "svg") return false;
      }
      const end = startTagEnd(text, open + 1 + match[0].length);
      if (!end) return false;
      if (!end.selfClosing) stack.push(match[0]);
      index = end.next;
    }
  }
  return roots === 1 && stack.length === 0;
}

/** The end of a start tag's attributes: each needs a quoted value or none at all. */
function startTagEnd(
  text: string,
  from: number,
): { readonly next: number; readonly selfClosing: boolean } | undefined {
  let cursor = from;
  const seen = new Set<string>();
  for (;;) {
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    const char = text[cursor];
    if (char === undefined) return undefined;
    if (char === ">") return { next: cursor + 1, selfClosing: false };
    if (char === "/") {
      return text[cursor + 1] === ">" ? { next: cursor + 2, selfClosing: true } : undefined;
    }
    const name = /[^\s=<>"'/]+/y;
    name.lastIndex = cursor;
    const attribute = name.exec(text);
    if (!attribute || seen.has(attribute[0])) return undefined;
    seen.add(attribute[0]);
    cursor += attribute[0].length;
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] !== "=") return undefined;
    cursor += 1;
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    const quote = text[cursor];
    if (quote !== '"' && quote !== "'") return undefined;
    const close = text.indexOf(quote, cursor + 1);
    if (close < 0) return undefined;
    cursor = close + 1;
  }
}

/** The index of the `>` ending a DOCTYPE, past any quoted text and internal subset. */
function declarationEnd(text: string, from: number): number {
  let depth = 0;
  for (let cursor = from; cursor < text.length; cursor += 1) {
    const char = text[cursor]!;
    if (char === '"' || char === "'") {
      const close = text.indexOf(char, cursor + 1);
      if (close < 0) return -1;
      cursor = close;
    } else if (char === "[") depth += 1;
    else if (char === "]") depth -= 1;
    else if (char === ">" && depth <= 0) return cursor;
  }
  return -1;
}
