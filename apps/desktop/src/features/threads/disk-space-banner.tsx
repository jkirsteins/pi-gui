import type { DesktopAppState } from "../../../contracts/desktop-state";
import { diskSpaceLine } from "../../../contracts/disk-space";

/** Shown while the disk level is low or critical, above every view. */
export function DiskSpaceBanner({ space }: { readonly space: DesktopAppState["diskSpace"] }) {
  if (!space) return null;
  const line = diskSpaceLine(space);
  return (
    <div
      className="disk-space-banner"
      data-testid="disk-space-banner"
      data-level={space.level}
      data-tone={line.tone}
      role="status"
    >
      <strong data-testid="disk-space-banner-title">{line.title}</strong>
      <span data-testid="disk-space-banner-detail">{line.detail}</span>
    </div>
  );
}
