import { sanitizeTextInput } from "@/lib/inputValidation";

/**
 * "How did you hear about us?" answers. Stored in profiles.heard_about as a stable key, optionally followed by a
 * detail: "google_search", "ai_assistant: ChatGPT", "other: my roommate's group chat". Older free-text answers
 * (no known key at the start) read as "other" with the whole text as the detail.
 */
export type HeardKey =
  | "google_search"
  | "ai_assistant"
  | "friend_classmate"
  | "advisor_professor"
  | "club_org"
  | "social_media"
  | "school_website"
  | "other";

export interface HeardOption {
  key: HeardKey;
  label: string;
  /** "text": the Other box. "which": optional "Which one?" follow-up. */
  detail?: { kind: "text" | "which"; max: number };
}

export const HEARD_OPTIONS: readonly HeardOption[] = [
  { key: "google_search", label: "Google search" },
  { key: "ai_assistant", label: "AI assistant (ChatGPT, Claude, Gemini…)", detail: { kind: "which", max: 60 } },
  { key: "friend_classmate", label: "A friend or classmate" },
  { key: "advisor_professor", label: "Pre-health advisor or professor" },
  { key: "club_org", label: "Student club or organization" },
  { key: "social_media", label: "Social media (TikTok, Instagram, Reddit…)", detail: { kind: "which", max: 60 } },
  { key: "school_website", label: "My school's website or newsletter" },
  { key: "other", label: "Other", detail: { kind: "text", max: 120 } },
];

/** One-tap choices for the dashboard setup card. Each stores a value the admin view already reads (key, optional detail). */
export const HEARD_CHIPS: readonly { label: string; value: HeardValue }[] = [
  { label: "ChatGPT", value: { key: "ai_assistant", detail: "ChatGPT" } },
  { label: "Claude", value: { key: "ai_assistant", detail: "Claude" } },
  { label: "Other AI assistant", value: { key: "ai_assistant", detail: "" } },
  { label: "Google", value: { key: "google_search", detail: "" } },
  { label: "Friend or club", value: { key: "friend_classmate", detail: "" } },
  { label: "Advisor", value: { key: "advisor_professor", detail: "" } },
  { label: "Social media", value: { key: "social_media", detail: "" } },
  { label: "Other", value: { key: "other", detail: "" } },
];

export interface HeardValue {
  key: HeardKey | "";
  detail: string;
}

export const EMPTY_HEARD: HeardValue = { key: "", detail: "" };

const KEYS = new Set<string>(HEARD_OPTIONS.map((o) => o.key));

export const heardOption = (key: string): HeardOption | undefined => HEARD_OPTIONS.find((o) => o.key === key);
export const heardLabel = (key: string): string => heardOption(key)?.label ?? "Other";
/** Short label for admin lists, without the examples in brackets. */
export const heardShortLabel = (key: string): string => heardLabel(key).replace(/\s*\(.*\)\s*$/, "");

/** Text to store for a choice, or null when nothing was picked. Detail is trimmed and capped to the option's limit. */
export function encodeHeard(v: HeardValue): string | null {
  const opt = v.key ? heardOption(v.key) : undefined;
  if (!opt) return null;
  const detail = opt.detail ? sanitizeTextInput(v.detail).replace(/\s+/g, " ").trim().slice(0, opt.detail.max) : "";
  return detail ? `${opt.key}: ${detail}` : opt.key;
}

/** Inverse of encodeHeard. Unknown or legacy free text becomes { key: "other", detail: <the text> }. */
export function decodeHeard(raw: string | null | undefined): HeardValue {
  const text = (raw ?? "").trim();
  if (!text) return EMPTY_HEARD;
  const i = text.indexOf(":");
  const head = i === -1 ? text : text.slice(0, i);
  if (KEYS.has(head)) return { key: head as HeardKey, detail: i === -1 ? "" : text.slice(i + 1).trim() };
  return { key: "other", detail: text };
}

export interface HeardGroup {
  key: HeardKey;
  label: string;
  count: number;
  /** Distinct detail strings (case-insensitive), most common first. */
  details: { text: string; count: number }[];
}

/** Counts per category for the admin card, biggest first. Details are listed under their category. */
export function groupHeard(rows: { heard_about: string }[]): HeardGroup[] {
  const groups = new Map<HeardKey, { count: number; details: Map<string, { text: string; count: number }> }>();
  for (const r of rows) {
    const v = decodeHeard(r.heard_about);
    if (!v.key) continue;
    const g = groups.get(v.key) ?? { count: 0, details: new Map() };
    g.count += 1;
    if (v.detail) {
      const k = v.detail.toLowerCase();
      const d = g.details.get(k);
      if (d) d.count += 1;
      else g.details.set(k, { text: v.detail, count: 1 });
    }
    groups.set(v.key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({
      key,
      label: heardShortLabel(key),
      count: g.count,
      details: [...g.details.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
