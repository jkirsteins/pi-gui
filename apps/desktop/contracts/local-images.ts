export const LOCAL_IMAGE_SCHEME = "pi-gui-local-image";

/**
 * The markdown image source when it names a local file: a path with one leading slash, a
 * Windows drive path, or a file URL. Network forms such as `//host` or `\\host` are not local.
 */
export function localImageSource(src: string): string | null {
  return /^\/(?![/\\])/.test(src) || /^[A-Za-z]:[/\\]/.test(src) || /^file:\/\//i.test(src)
    ? src
    : null;
}

/** The URL main serves a local markdown image on. `source` is the src as markdown gives it. */
export function localImageUrl(source: string): string {
  return `${LOCAL_IMAGE_SCHEME}://file/${encodeURIComponent(source)}`;
}

function decodeOrRaw(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The source as the user should read it: percent-encoding undone. */
export function localImageDisplaySource(source: string): string {
  return decodeOrRaw(source);
}

/** The file name the viewer shows for a local markdown image source. */
export function localImageName(source: string): string {
  let name = decodeOrRaw(source);
  if (/^file:\/\//i.test(source)) {
    try {
      name = decodeOrRaw(new URL(source).pathname);
    } catch {
      name = source;
    }
  }
  // A backslash separates only in a Windows drive path; elsewhere it is part of the name.
  const windowsDrive = /^[A-Za-z]:[\\/]/.test(name);
  const cut = windowsDrive
    ? Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"))
    : name.lastIndexOf("/");
  return name.slice(cut + 1);
}
