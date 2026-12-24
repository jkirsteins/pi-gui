import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, ChevronDownIcon } from "../../ui/icons";
import { PICK_WORKSPACE_KEY } from "../../app/actions/action-keys";
import { usePendingKeys } from "../../app/actions/use-desktop-actions";

export interface ProjectPickerProject {
  readonly id: string;
  readonly name: string;
}

interface ProjectPickerMenuProps {
  readonly projects: readonly ProjectPickerProject[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
  readonly onAddFolder: () => void;
  readonly onNewProject: () => void;
}

export function ProjectPickerMenu({
  projects,
  selectedId,
  onSelect,
  onAddFolder,
  onNewProject,
}: ProjectPickerMenuProps) {
  const [open, setOpen] = useState(false);
  const picking = usePendingKeys([PICK_WORKSPACE_KEY]).has(PICK_WORKSPACE_KEY);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const selected = projects.find((project) => project.id === selectedId) ?? projects[0];
  const entryCount = projects.length + 2;

  const openMenu = () => {
    const checkedIndex = projects.findIndex((project) => project.id === selected?.id);
    setFocusIndex(Math.max(checkedIndex, 0));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>("[role^='menuitem']");
    const item = items?.[focusIndex];
    item?.focus();
    item?.scrollIntoView?.({ block: "nearest" });
  }, [open, focusIndex]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);

  const closeAndRefocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && !open) {
      event.preventDefault();
      openMenu();
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setFocusIndex((index) => (index + 1) % entryCount);
        break;
      case "ArrowUp":
        event.preventDefault();
        setFocusIndex((index) => (index - 1 + entryCount) % entryCount);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeAndRefocus();
        break;
      case "Tab":
        triggerRef.current?.focus();
        setOpen(false);
        break;
    }
  };

  if (!selected) return null;

  return (
    <div
      className="project-picker"
      ref={rootRef}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        className="project-picker__button"
        type="button"
        data-testid="new-thread-project-picker"
        aria-label={`Project: ${selected.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="project-picker__name">{selected.name}</span>
        <ChevronDownIcon />
      </button>
      {open ? (
        <div
          ref={menuRef}
          className="workspace-menu review-menu__popover project-picker__menu"
          role="menu"
          aria-label="Project"
          onKeyDown={onMenuKeyDown}
        >
          {projects.map((project, index) => (
            <button
              key={project.id}
              className="workspace-menu__item review-menu__item"
              type="button"
              role="menuitemradio"
              aria-checked={project.id === selected.id}
              data-workspace-id={project.id}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => {
                closeAndRefocus();
                onSelect(project.id);
              }}
            >
              <span>{project.name}</span>
              {project.id === selected.id ? <CheckIcon /> : null}
            </button>
          ))}
          <div className="review-menu__divider" role="separator" />
          <button
            className="workspace-menu__item review-menu__item"
            type="button"
            role="menuitem"
            disabled={picking}
            tabIndex={focusIndex === projects.length ? 0 : -1}
            onClick={() => {
              setOpen(false);
              onAddFolder();
            }}
          >
            <span>Add folder...</span>
          </button>
          <button
            className="workspace-menu__item review-menu__item"
            type="button"
            role="menuitem"
            tabIndex={focusIndex === projects.length + 1 ? 0 : -1}
            onClick={() => {
              setOpen(false);
              onNewProject();
            }}
          >
            <span>New project...</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
