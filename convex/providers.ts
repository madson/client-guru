import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const get = query({
  args: {
    providerId: v.id("providers"),
  },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.providerId);
  },
});

export const getByWhatsAppPhone = query({
  args: {
    whatsappPhoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("providers")
      .withIndex("by_whatsapp_phone", (q) =>
        q.eq("whatsappPhoneNumber", args.whatsappPhoneNumber),
      )
      .unique();
  },
});

export const updateProfile = mutation({
  args: {
    providerId: v.id("providers"),
    businessName: v.optional(v.string()),
    serviceCategory: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    taxId: v.optional(v.string()),
    vatRate: v.optional(v.number()),
    currency: v.optional(v.string()),
    proposalTerms: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { providerId, ...updates } = args;
    await ctx.db.patch(providerId, {
      ...updates,
      updatedAt: Date.now(),
    });

    return await ctx.db.get(providerId);
  },
});
