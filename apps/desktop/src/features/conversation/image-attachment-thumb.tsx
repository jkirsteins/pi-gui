import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { trapDialogFocus } from "../../ui/dialog-focus";

export interface ViewerImage {
  readonly src: string;
  readonly name: string;
}

interface ImageAttachmentThumbProps {
  readonly src: string;
  readonly name: string;
  readonly className: string;
  /** The images the viewer steps through; the thumb's own image when omitted. */
  readonly group?: readonly ViewerImage[];
}

/** Image attachment thumbnail that opens the full image in a focused viewer when clicked. */
export function ImageAttachmentThumb({ src, name, className, group }: ImageAttachmentThumbProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <button
        aria-label={`View ${name}`}
        className={`image-attachment-thumb ${className}`}
        ref={triggerRef}
        title={name}
        type="button"
        onClick={() => setOpen(true)}
      >
        <img alt={name} src={src} />
      </button>
      {open ? (
        <ImageViewer
          images={group ?? [{ src, name }]}
          startIndex={
            group
              ? Math.max(
                  0,
                  group.findIndex((image) => image.src === src),
                )
              : 0
          }
          onClose={() => {
            setOpen(false);
            triggerRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

export function ImageViewer({
  images,
  startIndex,
  onClose,
}: {
  readonly images: readonly ViewerImage[];
  readonly startIndex: number;
  readonly onClose: () => void;
}) {
  const [index, setIndex] = useState(startIndex);
  const { src, name } = images[index] ?? images[0] ?? { src: "", name: "" };
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLButtonElement>(".image-viewer__close")?.focus();
  }, []);

  useEffect(() => {
    // A button that just became disabled drops focus; move it to an enabled viewer control.
    const dialog = dialogRef.current;
    const active = document.activeElement;
    if (
      !dialog ||
      (active instanceof HTMLButtonElement && !active.disabled && dialog.contains(active))
    ) {
      return;
    }
    const target = [".image-viewer__next", ".image-viewer__prev", ".image-viewer__close"]
      .map((selector) => dialog.querySelector<HTMLButtonElement>(selector))
      .find((button) => button !== null && !button.disabled);
    target?.focus();
  }, [index]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      trapDialogFocus(event, dialogRef.current);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === "ArrowLeft" ? -1 : 1;
      setIndex((current) => Math.min(images.length - 1, Math.max(0, current + step)));
    }
  };

  return createPortal(
    <div
      aria-label={name}
      aria-modal="true"
      className="image-viewer"
      data-testid="image-viewer"
      ref={dialogRef}
      role="dialog"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <img alt={name} className="image-viewer__image" src={src} />
      <div className="image-viewer__name" data-testid="image-viewer-name">
        {name}
      </div>
      {images.length > 1 ? (
        <>
          <button
            aria-label="Previous image"
            className="image-viewer__nav image-viewer__prev"
            disabled={index === 0}
            type="button"
            onClick={() => setIndex(index - 1)}
          >
            &lsaquo;
          </button>
          <button
            aria-label="Next image"
            className="image-viewer__nav image-viewer__next"
            disabled={index === images.length - 1}
            type="button"
            onClick={() => setIndex(index + 1)}
          >
            &rsaquo;
          </button>
        </>
      ) : null}
      <button
        aria-label="Close image"
        className="image-viewer__close"
        type="button"
        onClick={onClose}
      >
        ×
      </button>
    </div>,
    document.body,
  );
}
