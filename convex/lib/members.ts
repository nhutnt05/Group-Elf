// Resolve a name the model wrote ("Mom", "mẹ", "me", "Linh") to a member. Pure.

export type MemberRef = { id: string; displayName: string; aliases: string[] };

export type Resolution = { kind: "found"; id: string } | { kind: "none" } | { kind: "ambiguous"; ids: string[] };

/** Lowercase, no Vietnamese accents (đ → d), single spaces. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The speaker talking about themselves (EN + VI). Matched WITH accents:
// without them "mẹ" (mom) would read as "me" and "Minh" as "mình".
const SELF = new Set(["me", "i", "myself", "tôi", "toi", "tao", "mình", "em"]);

export function isSelf(name: string): boolean {
  return SELF.has(name.normalize("NFC").toLowerCase().replace(/[^\p{L} ]+/gu, "").trim());
}

/**
 * Exact match on display name or alias, accents and case ignored.
 * "me" / "tôi" / "tao" / "mình" → the speaker ("mẹ" and "Minh" are not).
 */
export function resolveMember(name: string, members: readonly MemberRef[], speakerId: string): Resolution {
  const key = normalizeName(name);
  if (!key) return { kind: "none" };
  if (isSelf(name)) return { kind: "found", id: speakerId };
  const ids = members
    .filter((m) => normalizeName(m.displayName) === key || m.aliases.some((a) => normalizeName(a) === key))
    .map((m) => m.id);
  if (ids.length === 1) return { kind: "found", id: ids[0] };
  return ids.length === 0 ? { kind: "none" } : { kind: "ambiguous", ids };
}

/** A tidy display name for a person the group mentions but who isn't in the chat ("mom" → "Mom"). */
export function displayNameFrom(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 40);
  return clean.charAt(0).toLocaleUpperCase() + clean.slice(1);
}
