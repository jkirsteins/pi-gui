import { useState } from "react";

/** A project's stored icon as an inert image; it renders nothing when the image fails to load. */
export function WorkspaceProjectIcon({
  url,
  className,
}: {
  readonly url: string;
  readonly className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === url) return null;
  return (
    <img
      alt=""
      className={className}
      draggable={false}
      src={url}
      onError={() => setFailedUrl(url)}
    />
  );
}
