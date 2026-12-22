// Fixed texts GroupElf sends without the LLM (docs/02 §4.1). Pure.
// English by default; groups with locale "vi" get Vietnamese. Short, no personal data.

export type Locale = "en" | "vi";

export function boardLink(appUrl: string, shareToken: string): string {
  return `${appUrl.replace(/\/+$/, "")}/g/${shareToken}`;
}

export function welcomeNotice(link: string, locale: Locale = "en"): string {
  if (locale === "vi")
    return [
      "👋 Chào cả nhà, mình là GroupElf! Mình ghi wishlist, chi tiêu chung và lịch hẹn của nhóm lên một bảng chung:",
      link,
      "Mình lưu: tên hiển thị, tin nhắn và tin nhắn thoại trong nhóm này, wishlist, khoản chi, sự kiện, vài ghi chú (size, dị ứng). Không lưu số điện thoại hay chat khác.",
      "Lệnh: @elf dừng · @elf bật · @elf xoá tôi · @elf privacy",
    ].join("\n");
  return [
    "👋 Hi everyone, I'm GroupElf! I keep the group's wishlists, shared expenses and plans on one live board:",
    link,
    "I store display names, this group's messages and voice notes, wishlists, expenses, events and a few notes (sizes, allergies). Never phone numbers or other chats.",
    "Commands: @elf stop · @elf start · @elf forget me · @elf privacy",
  ].join("\n");
}

export function privacyNotice(link?: string, locale: Locale = "en"): string {
  if (locale === "vi")
    return [
      "🔒 GroupElf lưu: tên hiển thị, tin nhắn và tin nhắn thoại trong nhóm này, wishlist, khoản chi, sự kiện, vài ghi chú (size, dị ứng). Khi trả lời, AI đọc tin nhắn đó và vài tin gần nhất. Không bao giờ lưu số điện thoại hay chat khác.",
      "@elf dừng = mình im lặng · @elf bật = bật lại · @elf xoá tôi = xoá dữ liệu của bạn",
      ...(link ? [link] : []),
    ].join("\n");
  return [
    "🔒 GroupElf stores display names, this group's messages and voice notes, wishlists, expenses, events and a few notes (sizes, allergies). When it answers, an AI reads that message and a few recent ones. Never phone numbers or other chats.",
    "@elf stop = I go quiet · @elf start = I'm back · @elf forget me = erase your data",
    ...(link ? [link] : []),
  ].join("\n");
}

export const pausedNotice = (locale: Locale = "en") =>
  locale === "vi" ? "⏸️ Đã tạm dừng. Nói “@elf bật” để gọi mình dậy." : "⏸️ Paused. Say “@elf start” to wake me up.";
export const resumedNotice = (locale: Locale = "en") => (locale === "vi" ? "▶️ Mình quay lại rồi!" : "▶️ I'm back!");
export const forgotNotice = (locale: Locale = "en") =>
  locale === "vi"
    ? "🧹 Đã xoá dữ liệu của bạn: wishlist tự thêm, ghi chú, nội dung tin nhắn. Khoản chi được giữ (tên: “Former member”) để số dư của mọi người vẫn đúng."
    : "🧹 Done, I forgot you: your own wishlist items, notes and message text are gone. Expenses stay (as “Former member”) so everyone's balances still add up.";
export const demoForgetOff = (locale: Locale = "en") =>
  locale === "vi"
    ? "🧪 Trong bản demo, “quên tôi” bị tắt để không xoá nhân vật mẫu. Trong group thật, lệnh này xoá dữ liệu của bạn."
    : "🧪 “Forget me” is off in the demo so the pretend family stays. In a real group chat it erases your data.";
// docs/03 §3: a voice note we couldn't transcribe within 30 s.
export const voiceFallback = (locale: Locale = "en") =>
  locale === "vi" ? "🙉 Mình nghe không rõ, bạn gõ chữ giúp nhé?" : "🙉 Couldn't hear that one, can you type it?";

// docs/03 §1.4: the model call failed. If a tool already saved something,
// say so (asking to retry would make a duplicate).
export const agentErrorNotice = (locale: Locale = "en", saved = false) =>
  saved
    ? locale === "vi"
      ? "✅ Đã lưu lên bảng, nhưng mình chưa trả lời được. Xem bảng nhé."
      : "✅ Saved to the board, but I couldn't finish my reply. Check the board."
    : locale === "vi"
      ? "🙈 Mình đang trục trặc, thử lại sau một phút nhé."
      : "🙈 Couldn't do that just now, try again in a minute.";

// Private chats have no group, so no locale: English.
export const DM_INTRO =
  "👋 I'm GroupElf. I work in group chats: add me to your family group. Your Secret Santa result arrives here, privately.";
export const DM_GROUP_ONLY = "Use this in the group chat: “@elf stop” / “@elf start”.";

// Secret Santa (inbound-first, docs/07 §3). The group only learns that a draw
// happened; each person asks for their own result in a private chat.
export function santaDrawnNotice(count: number, budget?: string, locale: Locale = "en"): string {
  if (locale === "vi")
    return `🎅 Đã bốc thăm Secret Santa cho ${count} người${budget ? `, ngân sách ${budget}` : ""}! Nhắn riêng cho mình chữ “santa” để xem bạn tặng ai.`;
  return `🎅 Secret Santa drawn for ${count} people${budget ? `, budget ${budget}` : ""}! DM me “santa” to see who you got.`;
}
export const SANTA_NONE = "🎅 No Secret Santa for you yet. In the group, say “@elf secret santa” to draw names.";

/** The private DM answer to "santa": one line per group the person plays in. */
export function santaRevealText(
  appUrl: string,
  reveals: ReadonlyArray<{ groupName: string; receiver: string; budget?: string; revealToken: string }>,
): string {
  const base = appUrl.replace(/\/+$/, "");
  const lines = reveals.map(
    (r) =>
      `🎅 ${r.groupName}: you're Secret Santa for ${r.receiver}${r.budget ? ` (budget ${r.budget})` : ""}. ${base}/santa/${r.revealToken}`,
  );
  return `${lines.join("\n")}\n🤫 Keep it secret!`;
}
