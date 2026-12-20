// Fixed texts GroupElf sends without the LLM (docs/02 §4.1). Pure.
// Bilingual by default (group locale is "vi"), short, no personal data.

export function boardLink(appUrl: string, shareToken: string): string {
  return `${appUrl.replace(/\/+$/, "")}/g/${shareToken}`;
}

export function welcomeNotice(link: string): string {
  return [
    "👋 Chào cả nhà, mình là GroupElf! Mình ghi wishlist, chi tiêu chung và lịch hẹn của nhóm lên một bảng chung:",
    link,
    "Mình lưu: tên hiển thị, wishlist, khoản chi, sự kiện, vài ghi chú ngắn. Không lưu số điện thoại hay chat khác.",
    "Lệnh: @elf dừng · @elf bật · @elf xoá tôi · @elf privacy",
    "(EN: I keep wishlists, shared expenses and events on a live board. I never store phone numbers. Commands: @elf stop / start / forget me / privacy)",
  ].join("\n");
}

export function privacyNotice(link?: string): string {
  return [
    "🔒 GroupElf lưu: tên hiển thị, wishlist, khoản chi, sự kiện, vài ghi chú ngắn. Không bao giờ lưu số điện thoại hay chat khác.",
    "@elf dừng = mình im lặng · @elf bật = bật lại · @elf xoá tôi = xoá dữ liệu của bạn",
    ...(link ? [link] : []),
    "(EN: I store display names, wishlists, expenses, events and short notes. Never phone numbers. @elf stop / start / forget me)",
  ].join("\n");
}

export const PAUSED_NOTICE = "⏸️ Đã tạm dừng. Nói “@elf bật” để gọi mình dậy. (Paused. Say @elf start to wake me.)";
export const RESUMED_NOTICE = "▶️ Mình quay lại rồi! (I'm back!)";
export const FORGOT_NOTICE =
  "🧹 Đã xoá dữ liệu của bạn: wishlist tự thêm, ghi chú, nội dung tin nhắn. Khoản chi được giữ (tên: “Former member”) để số dư của mọi người vẫn đúng. (Done — I forgot you.)";
export const DM_INTRO =
  "👋 Mình là GroupElf. Mình làm việc trong group chat: thêm mình vào group gia đình nhé. Secret Santa sẽ được báo riêng ở đây. (I work in group chats — add me to your family group.)";
// docs/03 §3: a voice note we couldn't transcribe within 30 s.
export const DEMO_FORGET_OFF =
  "🧪 Trong bản demo, “quên tôi” bị tắt để không xoá nhân vật mẫu. Trong group thật, lệnh này xoá dữ liệu của bạn. (Off in the demo; in a real chat it erases your data.)";
export const VOICE_FALLBACK = "🙉 Mình nghe không rõ, bạn gõ chữ giúp nhé? (Couldn't hear that one, can you type it?)";
export const DM_GROUP_ONLY = "Lệnh này dùng trong group nhé: “@elf dừng” / “@elf bật”. (Use this in the group.)";

// Secret Santa (inbound-first, docs/07 §3). The group only learns that a draw
// happened; each person asks for their own result in a private chat.
export function santaDrawnNotice(count: number, budget?: string): string {
  const b = budget ? `, ngân sách ${budget}` : "";
  const bEn = budget ? `, budget ${budget}` : "";
  return `🎅 Đã bốc thăm Secret Santa cho ${count} người${b}! Nhắn riêng cho mình chữ “santa” để xem bạn tặng ai. (Drawn for ${count}${bEn}! DM me “santa” to see who you got.)`;
}
export const SANTA_NONE =
  "🎅 Bạn chưa có Secret Santa nào. Trong group, nói “@elf secret santa” để bốc thăm. (No Secret Santa for you yet.)";

/** The private DM answer to "santa": one line per group the person plays in. */
export function santaRevealText(
  appUrl: string,
  reveals: ReadonlyArray<{ groupName: string; receiver: string; budget?: string; revealToken: string }>,
): string {
  const base = appUrl.replace(/\/+$/, "");
  const lines = reveals.map(
    (r) =>
      `🎅 ${r.groupName}: bạn là Secret Santa của ${r.receiver}${r.budget ? ` (ngân sách ${r.budget})` : ""}. You're Secret Santa for ${r.receiver}. ${base}/santa/${r.revealToken}`,
  );
  return `${lines.join("\n")}\n🤫 Giữ bí mật nhé! (Keep it secret!)`;
}
