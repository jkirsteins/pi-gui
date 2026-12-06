/**
 * User info, query and fragment can carry credentials (`?api_key=…`), so they are dropped;
 * a trailing `?…` says something was left out.
 */
export function redactUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // Nothing tells the secret parts apart; pi refuses this entry anyway.
    return "(invalid URL)";
  }
  const hasUserInfo = parsed.username !== "" || parsed.password !== "";
  const hasQuery = parsed.search !== "" || parsed.hash !== "";
  if (!hasUserInfo && !hasQuery) return url;
  parsed.username = "";
  parsed.password = "";
  parsed.search = "";
  parsed.hash = "";
  return hasQuery ? `${parsed.toString()}?…` : parsed.toString();
}

/** Redacts every http(s) URL in a piece of text, such as an error pi printed about a server. */
export function redactUrlsInText(text: string): string {
  return text.replace(/https?:\/\/[^\s"'<>)\]]+/gi, (url) => {
    // Sentence punctuation after a URL is not part of it.
    const trailing = /[.,;:!?]+$/.exec(url)?.[0] ?? "";
    return redactUrl(trailing ? url.slice(0, -trailing.length) : url) + trailing;
  });
}
