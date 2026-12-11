export const LOCAL_IMAGE_SCHEME = "pi-gui-local-image";

/** The markdown image source when it names a local file: an absolute path or a file URL. */
export function localImageSource(src: string): string | null {
  if (src.startsWith("//")) {
    return null;
  }
  return src.startsWith("/") || src.toLowerCase().startsWith("file://") ? src : null;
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
  const decoded = decodeOrRaw(source).replace(/^file:\/\//i, "");
  const withoutQuery = decoded.split(/[?#]/)[0] ?? decoded;
  return withoutQuery.slice(withoutQuery.lastIndexOf("/") + 1);
}
