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
  return { redirect, state: link.searchParams.get("state") };
}

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
