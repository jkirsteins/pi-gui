import { useState } from "react";

export type ProjectIconState = "shown" | "failed";

/** A project's stored icon as an inert image; it renders nothing when the image fails to load. */
export function WorkspaceProjectIcon({
  url,
  className,
  onStateChange,
}: {
  readonly url: string;
  readonly className: string;
  /** Reports whether the image loaded or failed, for the row that shows it. */
  readonly onStateChange?: (url: string, state: ProjectIconState) => void;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === url) return null;
  return (
    <img
      alt=""
      className={className}
      draggable={false}
      src={url}
      onLoad={() => onStateChange?.(url, "shown")}
      onError={() => {
        setFailedUrl(url);
        onStateChange?.(url, "failed");
      }}
    />
  );
}
