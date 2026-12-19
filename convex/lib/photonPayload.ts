// Maps a native Spectrum webhook body to what GroupElf ingests. Pure.
// Wire format: https://photon.codes/docs/webhooks/events.md
//   - content is a union tagged by `type`; an inline reply wraps the real
//     content in `content.content`; albums arrive as `type: "group"`.
//   - attachments and voice notes carry metadata + `id` only, never bytes.
//   - always keep a default arm: new content types appear without notice.
import { extractUrls } from "./text";

type WireContent = {
  type: string;
  text?: string;
  url?: string;
  id?: string;
  mimeType?: string;
  content?: WireContent;
  items?: Array<{ content?: WireContent }>;
};

export type WirePayload = {
  event?: string;
  space?: { id?: string; type?: string; phone?: string };
  message?: {
    id?: string;
    direction?: string;
    sender?: { id?: string };
    content?: WireContent;
  };
};

export type MessageKind = "text" | "audio" | "image" | "other";

export type Inbound = {
  spaceId: string;
  isDm: boolean;
  /** Our own iMessage line ("shared" on a pooled line); not personal data. */
  line?: string;
  messageId: string;
  /** Raw sender id (a phone number). Hash it before storing. */
  senderId: string;
  kind: MessageKind;
  text?: string;
  urls: string[];
  attachment?: { id: string; mimeType: string };
};

export type ParseResult = { ok: true; inbound: Inbound } | { ok: false; ignore: string };

const ignore = (reason: string): ParseResult => ({ ok: false, ignore: reason });

export function parsePayload(payload: WirePayload): ParseResult {
  if (payload.event !== "messages") return ignore(`event ${String(payload.event)}`);
  const { space, message } = payload;
  if (!space?.id || !message?.id || !message.content) return ignore("missing space or message");
  if (message.direction !== undefined && message.direction !== "inbound") return ignore("not inbound");
  const senderId = message.sender?.id;
  if (!senderId) return ignore("no sender");
  if (space.type !== "dm" && space.type !== "group") return ignore(`space type ${String(space.type)}`);

  const raw = message.content;
  const content = raw.type === "reply" && raw.content ? raw.content : raw;

  const base = {
    spaceId: space.id,
    isDm: space.type === "dm",
    line: space.phone,
    messageId: message.id,
    senderId,
  };

  switch (content.type) {
    case "text": {
      const text = content.text ?? "";
      return { ok: true, inbound: { ...base, kind: "text", text, urls: extractUrls(text) } };
    }
    case "richlink": {
      const url = content.url ?? "";
      return { ok: true, inbound: { ...base, kind: "text", text: url, urls: extractUrls(url) } };
    }
    case "voice":
    case "attachment": {
      const mimeType = content.mimeType ?? "application/octet-stream";
      const kind: MessageKind =
        content.type === "voice" || mimeType.startsWith("audio/") ? "audio" : mimeType.startsWith("image/") ? "image" : "other";
      const attachment = content.id ? { id: content.id, mimeType } : undefined;
      return { ok: true, inbound: { ...base, kind: attachment ? kind : "other", urls: [], attachment } };
    }
    case "group": {
      const items = content.items ?? [];
      const allImages = items.length > 0 && items.every((i) => i.content?.mimeType?.startsWith("image/"));
      return { ok: true, inbound: { ...base, kind: allImages ? "image" : "other", urls: [] } };
    }
    default:
      // reaction, read, poll, membership events, app cards, future types
      return ignore(`content ${content.type}`);
  }
}
