import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { normalizeSearchText } from "./lib/parsing";

export const listByProvider = query({
  args: {
    providerId: v.id("providers"),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("serviceItems")
      .withIndex("by_provider", (q) => q.eq("providerId", args.providerId))
      .collect();
  },
});

export const create = mutation({
  args: {
    providerId: v.id("providers"),
    name: v.string(),
    unit: v.string(),
    unitPrice: v.number(),
    vatRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("serviceItems", {
      providerId: args.providerId,
      name: args.name,
      searchName: normalizeSearchText(args.name),
      unit: args.unit,
      unitPrice: args.unitPrice,
      vatRate: args.vatRate,
      notes: args.notes,
      createdAt: now,
      updatedAt: now,
    });
  },
});
