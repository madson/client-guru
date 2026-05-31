import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { normalizeSearchText } from "./lib/parsing";

export const listByProvider = query({
  args: {
    providerId: v.id("providers"),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("clients")
      .withIndex("by_provider", (q) => q.eq("providerId", args.providerId))
      .order("desc")
      .collect();
  },
});

export const getBySearchName = internalQuery({
  args: {
    providerId: v.id("providers"),
    searchName: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("clients")
      .withIndex("by_provider_search_name", (q) =>
        q.eq("providerId", args.providerId).eq("searchName", args.searchName),
      )
      .first();
  },
});

export const upsertFromCommand = internalMutation({
  args: {
    providerId: v.id("providers"),
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const searchName = normalizeSearchText(args.name);
    const existing = await ctx.db
      .query("clients")
      .withIndex("by_provider_search_name", (q) =>
        q.eq("providerId", args.providerId).eq("searchName", searchName),
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        phone: args.phone ?? existing.phone,
        whatsappPhoneNumber: args.phone ?? existing.whatsappPhoneNumber,
        email: args.email ?? existing.email,
        address: args.address ?? existing.address,
        notes: args.notes ?? existing.notes,
        updatedAt: now,
      });

      return {
        clientId: existing._id,
        created: false,
      };
    }

    const clientId = await ctx.db.insert("clients", {
      providerId: args.providerId,
      name: args.name,
      searchName,
      phone: args.phone,
      whatsappPhoneNumber: args.phone,
      email: args.email,
      address: args.address,
      notes: args.notes,
      createdAt: now,
      updatedAt: now,
    });

    return {
      clientId,
      created: true,
    };
  },
});

export const create = mutation({
  args: {
    providerId: v.id("providers"),
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("clients", {
      providerId: args.providerId,
      name: args.name,
      searchName: normalizeSearchText(args.name),
      phone: args.phone,
      whatsappPhoneNumber: args.phone,
      email: args.email,
      address: args.address,
      notes: args.notes,
      createdAt: now,
      updatedAt: now,
    });
  },
});
