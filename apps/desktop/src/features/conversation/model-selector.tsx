import { BILLING_LABELS, type BillingType } from "@pi-gui/session-driver/billing";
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
import { pickerView } from "../../../contracts/client-core";

interface ModelSelectorProps {
  readonly runtime: RuntimeSnapshot | undefined;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly billing: BillingType | undefined;
  /** A lifecycle role thread keeps this billing type. */
  readonly lockedBilling?: BillingType | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelIsDefault: boolean;
  /** There is no usable default model, so the model button asks for one. */
  readonly asksForModel?: boolean;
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
  lockedBilling,
  thinkingLevel,
  modelIsDefault,
  asksForModel = false,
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
    () => buildModelOptions(runtime, { provider, modelId, billing, lockedBilling }),
    [runtime, provider, modelId, billing, lockedBilling],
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
  // No plan is claimed for "Sign in with ChatGPT" on openai.
  const shownType = selection.billing;
  const view = pickerView({
    billingLabel:
      shownType && !(provider === "openai" && shownType !== "api")
        ? BILLING_LABELS[shownType]
        : undefined,
    modelLabel:
      provider && modelId ? modelLabel(runtime, { provider, modelId, billing }) : undefined,
    thinkingLevel,
    modelIsDefault,
    asksForModel,
    thinkingIsDefault,
    showDefaultValue,
    hasModels: modelOptions.length > 0,
    shownModels: groupedModels.length > 0,
    filtering: modelFilter.trim().length > 0,
    showEmptyControl: showEmptyModelControl,
    unselectedLabel: unselectedModelLabel,
    emptyLabel: emptyModelLabel,
    emptyTitle: emptyModelTitle,
  });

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

  const { model, thinking } = view;
  if (!model && !thinking) {
    return null;
  }

  const close = () => setOpen("none");

  return (
    <span className="model-selector" ref={containerRef}>
      {model ? (
        <span className="model-selector__anchor">
          <button
            className="model-selector__badge"
            type="button"
            disabled={disabled}
            aria-busy={modelBusy || undefined}
            onClick={() => setOpen(open === "model" ? "none" : "model")}
          >
            {model.badge}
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
              {view.defaultModelLine ? (
                <PickerLine
                  label="Default"
                  isActive={model.isDefault}
                  meta={model.defaultValue}
                  onPick={onSetModelDefault}
                  onClose={close}
                />
              ) : null}
              {groupedModels.map((group) => (
                <div key={group.title}>
                  <div className="model-selector__group-title">{group.title}</div>
                  {group.items.map((option) => {
                    // On Default no model line is active, so a click on the model in use is a pick.
                    const isActive = !model.isDefault && isSelectedLine(option, selection);
                    return (
                      <PickerLine
                        key={`${option.providerId}:${option.value}`}
                        label={option.label}
                        isActive={isActive}
                        ignoresClick={isActive}
                        meta={isActive ? "active" : null}
                        onPick={() => onSetModel(option.providerId, option.modelId, option.billing)}
                        onClose={close}
                      />
                    );
                  })}
                </div>
              ))}
              {view.emptyHeading ? (
                <>
                  <div className="model-selector__group-title">{view.emptyHeading}</div>
                  {view.noMatch ? (
                    <div className="model-selector__empty">Try a different filter.</div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </span>
      ) : null}
      {thinking ? (
        <span className="model-selector__anchor">
          <button
            className="model-selector__badge"
            type="button"
            disabled={disabled}
            aria-busy={thinkingBusy || undefined}
            onClick={() => setOpen(open === "thinking" ? "none" : "thinking")}
          >
            {thinking.badge}
          </button>
          {open === "thinking" ? (
            <div
              className={`model-selector__dropdown ${dropdownPlacement === "below" ? "model-selector__dropdown--below" : ""}`}
              onWheel={(event) => event.stopPropagation()}
            >
              <div className="model-selector__group-title">Thinking Level</div>
              <PickerLine
                label="Default"
                isActive={thinking.isDefault}
                meta={thinking.defaultValue}
                onPick={onSetThinkingDefault}
                onClose={close}
              />
              {THINKING_OPTIONS.map((option) => {
                const isActive = !thinking.isDefault && option.value === thinkingLevel;
                return (
                  <PickerLine
                    key={option.value}
                    label={option.label}
                    isActive={isActive}
                    ignoresClick={isActive}
                    meta={option.description}
                    onPick={() => onSetThinking(option.value)}
                    onClose={close}
                  />
                );
              })}
            </div>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/**
 * One line of an open picker. An active value line ignores a click. A Default line never does:
 * a running thread then takes the default as it is now.
 */
function PickerLine({
  label,
  isActive,
  ignoresClick,
  meta,
  onPick,
  onClose,
}: {
  readonly label: string;
  readonly isActive: boolean;
  readonly ignoresClick?: boolean;
  readonly meta: string | null;
  readonly onPick: () => void;
  readonly onClose: () => void;
}) {
  return (
    <button
      className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
      type="button"
      onClick={() => {
        if (!ignoresClick) {
          onPick();
        }
        onClose();
      }}
    >
      <span className="model-selector__item-label">{label}</span>
      {meta ? <span className="model-selector__item-meta">{meta}</span> : null}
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
