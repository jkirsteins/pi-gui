import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BaseSyncStatus, PiDesktopApi } from "../../contracts/ipc";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon } from "../ui/icons";
import { baseSyncSentence } from "./base-sync-text";

interface BaseSyncChipProps {
  readonly api: PiDesktopApi;
  readonly workspaceId: string;
}

export function BaseSyncChip({ api, workspaceId }: BaseSyncChipProps) {
  const [status, setStatus] = useState<BaseSyncStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [fetching, setFetching] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [shift, setShift] = useState(0);
  // Only the latest request may update the chip, so an older answer never overwrites a newer one.
  const latest = useRef(0);

  const load = useCallback(
    async (fetch: boolean) => {
      const id = ++latest.current;
      if (fetch) setFetching(true);
      try {
        const result = await api.getBaseSync(workspaceId, fetch);
        if (id !== latest.current) return;
        setStatus(result);
        if (!result) setOpen(false);
      } catch (error) {
        console.error("[renderer] getBaseSync failed", error);
      } finally {
        if (id === latest.current) setFetching(false);
      }
    },
    [api, workspaceId],
  );

  useEffect(() => {
    setStatus(null);
    setOpen(false);
    setFetching(false);
    load(false).catch(() => undefined);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const popover = popoverRef.current;
      const chip = rootRef.current;
      if (!popover || !chip) return;
      const area = chip.closest(".main")?.getBoundingClientRect();
      const minLeft = (area?.left ?? 0) + 8;
      const maxRight = Math.min(window.innerWidth, area?.right ?? window.innerWidth) - 8;
      const chipLeft = chip.getBoundingClientRect().left;
      setShift(
        Math.max(minLeft - chipLeft, Math.min(0, maxRight - chipLeft - popover.offsetWidth)),
      );
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, status, fetching]);

  if (!status) return null;
  const sentence = baseSyncSentence(status);
  const inSync = status.ahead === 0 && status.behind === 0;
  const fetchedLine = fetching
    ? "Fetching..."
    : status.fetchedAt === undefined
      ? "Not fetched yet"
      : `Last fetched at ${new Date(status.fetchedAt).toLocaleTimeString()}`;

  return (
    <div className="base-sync" ref={rootRef}>
      <button
        type="button"
        className="base-sync__chip"
        data-testid="base-sync-chip"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={sentence}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !fetching) load(true).catch(() => undefined);
        }}
      >
        {inSync ? (
          <span data-testid="base-sync-check">
            <CheckIcon />
          </span>
        ) : (
          <>
            {status.ahead > 0 ? (
              <span data-testid="base-sync-ahead">
                <span aria-hidden="true">
                  <ArrowUpIcon />
                </span>
                {status.ahead}
              </span>
            ) : null}
            {status.behind > 0 ? (
              <span data-testid="base-sync-behind">
                <span aria-hidden="true">
                  <ArrowDownIcon />
                </span>
                {status.behind}
              </span>
            ) : null}
          </>
        )}
      </button>
      {open ? (
        <div
          className="workspace-menu base-sync__popover"
          role="dialog"
          ref={popoverRef}
          style={{ left: shift }}
          aria-label="Base branch sync"
        >
          <p data-testid="base-sync-sentence">{sentence}</p>
          {status.fetchError ? (
            <p role="alert" data-testid="base-sync-error">
              Fetch failed: {status.fetchError}
            </p>
          ) : null}
          <p data-testid="base-sync-fetched">{fetchedLine}</p>
          <button
            type="button"
            disabled={fetching}
            onClick={() => {
              load(true).catch(() => undefined);
            }}
          >
            Refresh
          </button>
        </div>
      ) : null}
    </div>
  );
}
