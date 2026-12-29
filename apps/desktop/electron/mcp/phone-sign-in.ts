import { access, mkdtemp, symlink } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

export interface PhoneSignInLink {
  readonly redirect: string;
  readonly state: string | null;
}

/** What the phone needs from a sign-in link; undefined when the phone cannot catch its redirect. */
export function phoneSignInLink(url: string): PhoneSignInLink | undefined {
  const link = parseUrl(url);
  if (
    !link ||
    !(
      link.protocol === "https:" ||
      (link.protocol === "http:" && LOOPBACK_HOSTS.has(link.hostname))
    )
  ) {
    return undefined;
  }
  const [redirect, ...others] = link.searchParams.getAll("redirect_uri");
  if (redirect === undefined || others.length > 0) return undefined;
  const target = parseUrl(redirect);
  if (target?.protocol !== "http:" || !LOOPBACK_HOSTS.has(target.hostname) || !target.port) {
    return undefined;
  }
  return { redirect: target.href, state: link.searchParams.get("state") };
}

/**
 * The address the Mac calls to finish the sign-in: the link's own redirect address with the query
 * the phone caught. Undefined when what the phone caught is not that address.
 */
export function redirectToDeliver(link: PhoneSignInLink, redirected: string): URL | undefined {
  const caught = parseUrl(redirected);
  const target = parseUrl(link.redirect);
  if (!caught || !target) return undefined;
  const states = caught.searchParams.getAll("state");
  if (
    caught.protocol !== target.protocol ||
    caught.host !== target.host ||
    caught.pathname !== target.pathname ||
    caught.username !== "" ||
    caught.password !== "" ||
    states.length !== 1 ||
    states[0] !== link.state
  ) {
    return undefined;
  }
  // pi serves `localhost` on 127.0.0.1 only; another process may hold the same port on ::1.
  if (target.hostname === "localhost") target.hostname = "127.0.0.1";
  target.search = caught.search;
  return target;
}

/**
 * Calls the sign-in's own redirect address. It holds the authorization code, so it goes only into
 * plain request options, which `node:http` debug output does not print, and into no error.
 */
export function deliverRedirect(target: URL, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: target.hostname.replace(/^\[|\]$/g, ""),
      port: Number(target.port),
      path: target.pathname + target.search,
      method: "GET",
      // An agent of its own reads no proxy settings, so the code goes only to pi's listener.
      agent: false,
      signal: AbortSignal.timeout(timeoutMs),
    });
    outgoing.on("response", (response) => {
      response.resume();
      resolve();
    });
    outgoing.on("error", () => reject(new Error("delivery failed")));
    outgoing.end();
  });
}

/**
 * `text` with every non-empty value replaced by `[redacted]`: the value itself, URL-encoded and
 * form-encoded, in any letter case, the longest form first.
 */
export function withoutValues(text: string, values: readonly string[]): string {
  const forms = values
    .filter((value) => value !== "")
    .flatMap((value) => [
      value,
      encodeURIComponent(value),
      new URLSearchParams([["c", value]]).toString().slice(2),
    ]);
  return [...new Set(forms)]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (result, form) =>
        result.replace(new RegExp(form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[redacted]"),
      text,
    );
}

let noBrowserFolder: Promise<string> | undefined;

/** A `PATH` on which `open` does nothing, so pi's sign-in opens no browser on the Mac. */
export async function noBrowserPath(): Promise<string> {
  // The system can empty the temporary folder while the app runs.
  const usable = await noBrowserFolder?.then(isUsable, () => false);
  if (!usable) noBrowserFolder = makeNoBrowserFolder();
  return [await noBrowserFolder, process.env.PATH].filter(Boolean).join(delimiter);
}

async function isUsable(folder: string): Promise<boolean> {
  return access(join(folder, "open")).then(
    () => true,
    () => false,
  );
}

async function makeNoBrowserFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "pi-gui-no-browser-"));
  await symlink("/usr/bin/true", join(folder, "open"));
  return folder;
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
