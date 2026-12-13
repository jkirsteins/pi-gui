import { homedir } from "node:os";
import { resolve } from "node:path";

const SEPARATORS = new Set(["&&", "||", ";", "|", "&", "\n", "(", ")"]);

/** Splits a shell command into words and separators, honouring quotes and backslashes. */
export function shellWords(command: string): string[] {
  const words: string[] = [];
  let word = "";
  let started = false;
  const flush = () => {
    if (started) words.push(word);
    word = "";
    started = false;
  };
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i]!;
    if (ch === "'") {
      const end = command.indexOf("'", i + 1);
      const stop = end < 0 ? command.length : end;
      word += command.slice(i + 1, stop);
      started = true;
      i = stop;
    } else if (ch === '"') {
      started = true;
      for (i += 1; i < command.length && command[i] !== '"'; i += 1) {
        if (command[i] === "\\" && i + 1 < command.length) i += 1;
        word += command[i];
      }
    } else if (ch === "\\" && i + 1 < command.length) {
      if (command[i + 1] !== "\n") word += command[i + 1];
      started = true;
      i += 1;
    } else if (ch === "\n" || ch === ";" || ch === "(" || ch === ")") {
      flush();
      words.push(ch);
    } else if (ch === "&" || ch === "|") {
      flush();
      const double = command[i + 1] === ch;
      words.push(double ? ch + ch : ch);
      if (double) i += 1;
    } else if (ch === " " || ch === "\t") {
      flush();
    } else {
      word += ch;
      started = true;
    }
  }
  flush();
  return words;
}

function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/") ? homedir() + path.slice(1) : path;
}

/** Git's global options whose value may be the next word. `-C` is handled on its own, because it changes the folder. */
const VALUE_OPTIONS = new Set(["-c", "--git-dir", "--work-tree", "--namespace", "--config-env"]);

export interface GitCall {
  /** Undefined when `--git-dir` or `--work-tree` names the repository, so the folder is not known. */
  readonly dir: string | undefined;
  readonly args: readonly string[];
}

/** The `git` calls in a shell command. Each runs in its `-C` folder, else the folder of the last `cd` before it, else `cwd`. `args` start at the subcommand. */
export function gitCalls(command: string, cwd: string): GitCall[] {
  const calls: GitCall[] = [];
  let dir = cwd;
  let segment: string[] = [];
  const finish = () => {
    const gitAt = segment.findIndex((word) => word === "git" || word.endsWith("/git"));
    if (segment[0] === "cd" && segment[1] && segment[1] !== "-") {
      dir = resolve(dir, expandHome(segment[1]));
    } else if (gitAt >= 0) {
      const words = segment.slice(gitAt + 1);
      let target: string | undefined = dir;
      for (let i = 0; i < words.length; i += 1) {
        const word = words[i]!;
        if (/^--(git-dir|work-tree)(=|$)/.test(word)) target = undefined;
        if (word === "-C" && i + 1 < words.length) {
          if (target !== undefined) target = resolve(target, expandHome(words[i + 1]!));
          i += 1;
        } else if (VALUE_OPTIONS.has(word) && i + 1 < words.length) {
          i += 1;
        } else if (!word.startsWith("-")) {
          calls.push({ dir: target, args: words.slice(i) });
          break;
        }
      }
    }
    segment = [];
  };
  for (const word of shellWords(command)) {
    if (SEPARATORS.has(word)) finish();
    else segment.push(word);
  }
  finish();
  return calls;
}
