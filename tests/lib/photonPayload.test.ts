import { describe, expect, test } from "vitest";
import { type WirePayload, parsePayload } from "../../convex/../convex/lib/photonPayload";

// Shapes follow https://photon.codes/docs/webhooks/events.md (see docs/07 §6).
function wire(content: unknown, over: Partial<{ type: string; direction: string; event: string; sender: string }> = {}) {
  return {
    event: over.event ?? "messages",
    space: { id: over.type === "dm" ? "any;-;+84901234567" : "chat-guid-1", platform: "iMessage", type: over.type ?? "group", phone: "shared" },
    message: {
      id: "msg-1",
      direction: over.direction ?? "inbound",
      timestamp: "2026-12-19T10:00:00Z",
      sender: { id: over.sender ?? "+84901234567" },
      content,
    },
  } as WirePayload;
}

describe("parsePayload", () => {
  test("text in a group, with links", () => {
    const r = parsePayload(wire({ type: "text", text: "@elf add https://tiki.vn/x" }));
    expect(r).toEqual({
      ok: true,
      inbound: {
        spaceId: "chat-guid-1",
        isDm: false,
        line: "shared",
        messageId: "msg-1",
        senderId: "+84901234567",
        kind: "text",
        text: "@elf add https://tiki.vn/x",
        urls: ["https://tiki.vn/x"],
      },
    });
  });

  test("DM is flagged; empty text is allowed", () => {
    const r = parsePayload(wire({ type: "text" }, { type: "dm" }));
    expect(r.ok && r.inbound.isDm).toBe(true);
    expect(r.ok && r.inbound.text).toBe("");
  });

  test("an inline reply is unwrapped", () => {
    const r = parsePayload(wire({ type: "reply", target: "m0", content: { type: "text", text: "yes" } }));
    expect(r.ok && r.inbound.text).toBe("yes");
  });

  test("a rich link becomes text with its url", () => {
    const r = parsePayload(wire({ type: "richlink", url: "https://shopee.vn/a" }));
    expect(r.ok && r.inbound).toMatchObject({ kind: "text", text: "https://shopee.vn/a", urls: ["https://shopee.vn/a"] });
    const empty = parsePayload(wire({ type: "richlink" }));
    expect(empty.ok && empty.inbound).toMatchObject({ kind: "text", text: "", urls: [] });
  });

  test("voice notes and audio attachments are audio", () => {
    const voice = parsePayload(wire({ type: "voice", id: "att-1", mimeType: "audio/x-caf" }));
    expect(voice.ok && voice.inbound).toMatchObject({ kind: "audio", attachment: { id: "att-1", mimeType: "audio/x-caf" } });
    const m4a = parsePayload(wire({ type: "attachment", id: "att-2", name: "a.m4a", mimeType: "audio/mp4" }));
    expect(m4a.ok && m4a.inbound.kind).toBe("audio");
  });

  test("images and other files", () => {
    const img = parsePayload(wire({ type: "attachment", id: "a", mimeType: "image/jpeg" }));
    expect(img.ok && img.inbound.kind).toBe("image");
    const pdf = parsePayload(wire({ type: "attachment", id: "b", mimeType: "application/pdf" }));
    expect(pdf.ok && pdf.inbound.kind).toBe("other");
    const unknown = parsePayload(wire({ type: "attachment", id: "c" }));
    expect(unknown.ok && unknown.inbound.attachment?.mimeType).toBe("application/octet-stream");
    const noId = parsePayload(wire({ type: "attachment", mimeType: "image/png" }));
    expect(noId.ok && noId.inbound).toMatchObject({ kind: "other", attachment: undefined });
  });

  test("albums: image only if every item is an image", () => {
    const img = { content: { type: "attachment", id: "x", mimeType: "image/png" } };
    const pdf = { content: { type: "attachment", id: "y", mimeType: "application/pdf" } };
    expect(parsePayload(wire({ type: "group", items: [img, img] })).ok).toBe(true);
    const all = parsePayload(wire({ type: "group", items: [img, img] }));
    expect(all.ok && all.inbound.kind).toBe("image");
    const mixed = parsePayload(wire({ type: "group", items: [img, pdf] }));
    expect(mixed.ok && mixed.inbound.kind).toBe("other");
    const empty = parsePayload(wire({ type: "group" }));
    expect(empty.ok && empty.inbound.kind).toBe("other");
  });

  test("ignores what GroupElf does not ingest", () => {
    expect(parsePayload(wire({ type: "reaction", emoji: "❤️" })).ok).toBe(false);
    expect(parsePayload(wire({ type: "text", text: "x" }, { event: "typing" })).ok).toBe(false);
    expect(parsePayload(wire({ type: "text", text: "x" }, { direction: "outbound" })).ok).toBe(false);
    expect(parsePayload(wire({ type: "text", text: "x" }, { sender: "" })).ok).toBe(false);
    expect(parsePayload(wire({ type: "text", text: "x" }, { type: "channel" })).ok).toBe(false);
    expect(parsePayload({ event: "messages" }).ok).toBe(false);
    const noDirection = wire({ type: "text", text: "x" });
    delete noDirection.message!.direction;
    expect(parsePayload(noDirection).ok).toBe(true);
    const noSender = wire({ type: "text", text: "x" });
    delete noSender.message!.sender;
    expect(parsePayload(noSender)).toEqual({ ok: false, ignore: "no sender" });
  });
});
