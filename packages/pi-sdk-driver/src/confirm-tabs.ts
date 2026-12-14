import type {
  HostUiBadgeTone,
  HostUiOutline,
  HostUiOutlineDetail,
  HostUiOutlineGroup,
  HostUiOutlineItem,
  HostUiTab,
  HostUiTextChange,
} from "@pi-gui/session-driver";

const MAX_TABS = 8;

/**
 * The tabs an extension attached to a confirmation's options, which pi passes through untouched.
 * All or nothing: a malformed list is dropped so the card falls back to the message.
 */
export function confirmTabs(opts: unknown): readonly HostUiTab[] | undefined {
  const tabs = (opts as { readonly tabs?: unknown } | undefined)?.tabs;
  if (!Array.isArray(tabs) || tabs.length === 0 || tabs.length > MAX_TABS) return undefined;
  const valid: HostUiTab[] = [];
  for (const tab of tabs as unknown[]) {
    const { label, markdown, outline } = (tab ?? {}) as {
      label?: unknown;
      markdown?: unknown;
      outline?: unknown;
    };
    if (typeof label !== "string" || !label.trim() || typeof markdown !== "string") {
      return undefined;
    }
    const checked = outlineOf(outline);
    valid.push(checked ? { label, markdown, outline: checked } : { label, markdown });
  }
  return valid;
}

type Rec = Record<string, unknown>;

const isRec = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

const toneOf = (value: unknown): HostUiBadgeTone | undefined =>
  value === "added" || value === "removed" || value === "changed" ? value : undefined;

function changeOf(value: unknown): HostUiTextChange | undefined {
  if (!isRec(value) || typeof value.before !== "string" || typeof value.after !== "string")
    return undefined;
  if (value.note !== undefined && !isText(value.note)) return undefined;
  return {
    ...(value.note === undefined ? {} : { note: value.note }),
    before: value.before,
    after: value.after,
  };
}

/** A malformed outline is dropped alone: the tab's markdown is a full fallback. */
function outlineOf(value: unknown): HostUiOutline | undefined {
  if (!isRec(value) || !isRec(value.detailNoun)) return undefined;
  const { one, other } = value.detailNoun;
  if (!isText(one) || !isText(other)) return undefined;
  if (!Array.isArray(value.groups) || value.groups.length === 0) return undefined;
  const groups: HostUiOutlineGroup[] = [];
  for (const group of value.groups as unknown[]) {
    const checked = groupOf(group);
    if (!checked) return undefined;
    groups.push(checked);
  }
  return { detailNoun: { one, other }, groups };
}

function groupOf(value: unknown): HostUiOutlineGroup | undefined {
  if (!isRec(value) || !isText(value.title) || typeof value.markdown !== "string") return undefined;
  if (!Array.isArray(value.items)) return undefined;
  const items: HostUiOutlineItem[] = [];
  for (const item of value.items as unknown[]) {
    const checked = itemOf(item);
    if (!checked) return undefined;
    items.push(checked);
  }
  const change = changeOf(value.change);
  return { title: value.title, markdown: value.markdown, ...(change ? { change } : {}), items };
}

function itemOf(value: unknown): HostUiOutlineItem | undefined {
  if (!isRec(value) || !isText(value.title) || typeof value.markdown !== "string") return undefined;
  if (value.badge !== undefined && !isText(value.badge)) return undefined;
  if (!Array.isArray(value.details)) return undefined;
  const details: HostUiOutlineDetail[] = [];
  for (const detail of value.details as unknown[]) {
    const checked = detailOf(detail);
    if (!checked) return undefined;
    details.push(checked);
  }
  const tone = toneOf(value.badgeTone);
  const change = changeOf(value.change);
  return {
    title: value.title,
    markdown: value.markdown,
    ...(change ? { change } : {}),
    details,
    ...(value.badge === undefined ? {} : { badge: value.badge }),
    ...(tone ? { badgeTone: tone } : {}),
  };
}

function detailOf(value: unknown): HostUiOutlineDetail | undefined {
  if (!isRec(value) || !isText(value.title) || typeof value.markdown !== "string") return undefined;
  if (value.badge !== undefined && !isText(value.badge)) return undefined;
  const tone = toneOf(value.badgeTone);
  const change = changeOf(value.change);
  return {
    title: value.title,
    markdown: value.markdown,
    ...(change ? { change } : {}),
    ...(value.badge === undefined ? {} : { badge: value.badge }),
    ...(tone ? { badgeTone: tone } : {}),
  };
}
