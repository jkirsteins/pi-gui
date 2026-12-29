import type { BillingType } from "@pi-gui/session-driver/billing";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  buildModelOptions,
  MODEL_OPTIONS_EMPTY_TITLE,
  type ComposerModelOption,
} from "./composer-commands";
import {
  THINKING_OPTIONS,
  isSelectedLine,
  modelLabel,
  shownBilling,
} from "../../../contracts/model-options";

interface ModelSelectorProps {
  readonly runtime: RuntimeSnapshot | undefined;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing: BillingType | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelIsDefault: boolean;
  readonly thinkingIsDefault: boolean;
  /** A running thread: the Default line names the value the thread runs on. */
  readonly showDefaultValue?: boolean;
  readonly disabled?: boolean;
  readonly modelBusy?: boolean;
  readonly thinkingBusy?: boolean;
  readonly dropdownPlacement?: "above" | "below";
  readonly showEmptyModelControl?: boolean;
  readonly unselectedModelLabel?: string;
  readonly emptyModelLabel?: string;
  readonly emptyModelTitle?: string;
  readonly onSetModel: (provider: string, modelId: string, billing?: BillingType) => void;
  readonly onSetThinking: (level: string) => void;
  readonly onSetModelDefault: () => void;
  readonly onSetThinkingDefault: () => void;
}

type OpenDropdown = "none" | "model" | "thinking";

export function ModelSelector({
  runtime,
  provider,
  modelId,
  billing,
  thinkingLevel,
  modelIsDefault,
  thinkingIsDefault,
  showDefaultValue = false,
  disabled,
  modelBusy,
  thinkingBusy,
  dropdownPlacement = "above",
  showEmptyModelControl = false,
  unselectedModelLabel = "Choose model",
  emptyModelLabel = "Choose model",
  emptyModelTitle = MODEL_OPTIONS_EMPTY_TITLE,
  onSetModel,
  onSetThinking,
  onSetModelDefault,
  onSetThinkingDefault,
}: ModelSelectorProps) {
  const [open, setOpen] = useState<OpenDropdown>("none");
  const [modelFilter, setModelFilter] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const modelOptions = useMemo(
    () => buildModelOptions(runtime, { provider, modelId, billing }),
    [runtime, provider, modelId, billing],
  );
  const filteredModels = useMemo(() => {
    if (!modelFilter) return modelOptions;
    const q = modelFilter.toLowerCase();
    return modelOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.description.toLowerCase().includes(q) ||
        opt.group.toLowerCase().includes(q),
    );
  }, [modelOptions, modelFilter]);

  const groupedModels = useMemo(() => groupOptions(filteredModels), [filteredModels]);
  const selection = {
    provider,
    modelId,
    billing: shownBilling(runtime, { provider, billing }),
  };
  const hasAvailableModelOptions = modelOptions.length > 0;
  const hasModelControl = Boolean(provider && modelId) || hasAvailableModelOptions;
  const shouldRenderModelControl = hasModelControl || showEmptyModelControl;
  const runningModelLabel =
    provider && modelId ? modelLabel(runtime, { provider, modelId, billing }) : undefined;
  const modelBadgeLabel = modelIsDefault
    ? "Default"
    : (runningModelLabel ?? (hasAvailableModelOptions ? unselectedModelLabel : emptyModelLabel));
  const noMatchingModels =
    hasAvailableModelOptions && modelFilter.trim().length > 0 && groupedModels.length === 0;

  useEffect(() => {
    if (open === "none") {
      setModelFilter("");
      return undefined;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen("none");
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen("none");
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!shouldRenderModelControl && !thinkingLevel) {
    return null;
  }

  return (
    <span className="model-selector" ref={containerRef}>
      {shouldRenderModelControl ? (
        <span className="model-selector__anchor">
          <button
            className="model-selector__badge"
            type="button"
            disabled={disabled}
            aria-busy={modelBusy || undefined}
            onClick={() => setOpen(open === "model" ? "none" : "model")}
          >
            {modelBadgeLabel}
          </button>
          {open === "model" ? (
            <div
              className={`model-selector__dropdown ${dropdownPlacement === "below" ? "model-selector__dropdown--below" : ""}`}
              onWheel={(event) => event.stopPropagation()}
            >
              <div className="model-selector__filter">
                <input
                  className="model-selector__filter-input"
                  placeholder="Filter models..."
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  autoFocus
                />
              </div>
              {modelFilter ? null : (
                <DefaultLine
                  isActive={modelIsDefault}
                  value={showDefaultValue && modelIsDefault ? runningModelLabel : undefined}
                  onPick={() => {
                    if (!modelIsDefault) {
                      onSetModelDefault();
                    }
                    setOpen("none");
                  }}
                />
              )}
              {groupedModels.map((group) => (
                <div key={group.title}>
                  <div className="model-selector__group-title">{group.title}</div>
                  {group.items.map((option) => {
                    const isActive = !modelIsDefault && isSelectedLine(option, selection);
                    return (
                      <button
                        className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
                        key={`${option.providerId}:${option.value}`}
                        type="button"
                        onClick={() => {
                          if (!isActive) {
                            onSetModel(option.providerId, option.modelId, option.billing);
                          }
                          setOpen("none");
                        }}
                      >
                        <span className="model-selector__item-label">{option.label}</span>
                        {isActive ? (
                          <span className="model-selector__item-meta">active</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
              {groupedModels.length === 0 ? (
                <>
                  <div className="model-selector__group-title">
                    {noMatchingModels ? "No matching models" : emptyModelTitle}
                  </div>
                  {noMatchingModels ? (
                    <div className="model-selector__empty">Try a different filter.</div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </span>
      ) : null}
      {thinkingLevel ? (
        <span className="model-selector__anchor">
          <button
            className="model-selector__badge"
            type="button"
            disabled={disabled}
            aria-busy={thinkingBusy || undefined}
            onClick={() => setOpen(open === "thinking" ? "none" : "thinking")}
          >
            {thinkingIsDefault ? "Default" : thinkingLevel}
          </button>
          {open === "thinking" ? (
            <div
              className={`model-selector__dropdown ${dropdownPlacement === "below" ? "model-selector__dropdown--below" : ""}`}
              onWheel={(event) => event.stopPropagation()}
            >
              <div className="model-selector__group-title">Thinking Level</div>
              <DefaultLine
                isActive={thinkingIsDefault}
                value={showDefaultValue && thinkingIsDefault ? thinkingLevel : undefined}
                onPick={() => {
                  if (!thinkingIsDefault) {
                    onSetThinkingDefault();
                  }
                  setOpen("none");
                }}
              />
              {THINKING_OPTIONS.map((option) => {
                const isActive = !thinkingIsDefault && option.value === thinkingLevel;
                return (
                  <button
                    className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
                    key={option.value}
                    type="button"
                    onClick={() => {
                      if (!isActive) {
                        onSetThinking(option.value);
                      }
                      setOpen("none");
                    }}
                  >
                    <span className="model-selector__item-label">{option.label}</span>
                    <span className="model-selector__item-meta">{option.description}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

function DefaultLine({
  isActive,
  value,
  onPick,
}: {
  readonly isActive: boolean;
  readonly value: string | undefined;
  readonly onPick: () => void;
}) {
  return (
    <button
      className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
      type="button"
      onClick={onPick}
    >
      <span className="model-selector__item-label">Default</span>
      {value ? <span className="model-selector__item-meta">{value}</span> : null}
    </button>
  );
}

interface ModelGroup {
  readonly title: string;
  readonly items: readonly ComposerModelOption[];
}

function groupOptions(options: readonly ComposerModelOption[]): readonly ModelGroup[] {
  const groups = new Map<string, ComposerModelOption[]>();
  for (const option of options) {
    const existing = groups.get(option.group);
    if (existing) {
      existing.push(option);
    } else {
      groups.set(option.group, [option]);
    }
  }
  return Array.from(groups.entries()).map(([title, items]) => ({ title, items }));
}
