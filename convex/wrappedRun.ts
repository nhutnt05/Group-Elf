"use node";
// Background half of wrapItUp: Treg image → Convex storage → wrapped.save.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { captureError } from "./integrations/sentry";
import { generateWrappedImage } from "./integrations/treg";

export const generate = internalAction({
  args: { groupId: v.id("groups"), requestKey: v.string() },
  returns: v.null(),
  handler: async (ctx, { groupId, requestKey }) => {
    const image = await generateWrappedImage(`wrapped:${requestKey}`);
    if (!image.ok) {
      console.warn(`[wrapped] ${image.reason}`);
      if (image.configured) await captureError(new Error(image.reason), { where: "wrapped.generate", groupId });
      await ctx.runMutation(internal.wrapped.failed, { groupId, requestKey });
      return null;
    }
    const storageId = await ctx.storage.store(new Blob([image.bytes], { type: image.mimeType }));
    await ctx.runMutation(internal.wrapped.save, { groupId, storageId, model: image.model, requestKey });
    return null;
  },
});
