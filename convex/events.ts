// Events (docs/03 §1.3 addEvent): dates parsed by chrono-node in the group timezone.
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { fail, logActivity, ok, toolResultValidator } from "./activity";
import { parseWhen } from "./lib/when";

export const add = internalMutation({
  args: {
    groupId: v.id("groups"),
    speakerId: v.id("members"),
    sourceMessageId: v.optional(v.id("messages")),
    title: v.string(),
    whenText: v.string(),
    location: v.optional(v.string()),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const when = parseWhen(args.whenText, Date.now(), group.timezone);
    if (!when.ok) {
      return fail(
        when.reason === "past"
          ? `"${args.whenText}" is in the past. Ask for the date.`
          : `Couldn't tell the day from "${args.whenText}". Ask which day and time.`,
      );
    }
    const title = args.title.trim().slice(0, 120) || "Event";
    const location = args.location?.trim().slice(0, 120) || undefined;
    await ctx.db.insert("events", {
      groupId: group._id,
      title,
      startsAt: when.startsAt,
      location,
      sourceMessageId: args.sourceMessageId,
      createdAt: Date.now(),
    });
    const date = new Intl.DateTimeFormat(group.locale === "vi" ? "vi-VN" : "en-US", {
      timeZone: group.timezone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(when.startsAt));
    await logActivity(ctx, group._id, "📅", `${title} — ${date}`, args.sourceMessageId);
    return ok(`Saved “${title}” on ${date}${location ? ` at ${location}` : ""}.`);
  },
});
