import { v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";

async function recalculateProposal(
  ctx: MutationCtx,
  proposalId: Id<"proposals">,
) {
  const proposal = await ctx.db.get(proposalId);
  if (!proposal) {
    throw new Error("Proposal not found");
  }

  const items = await ctx.db
    .query("proposalItems")
    .withIndex("by_proposal", (q) => q.eq("proposalId", proposalId))
    .collect();

  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + item.lineSubtotal, 0),
  );
  const vatTotal = roundMoney(
    items.reduce((sum, item) => sum + item.lineVatTotal, 0),
  );

  await ctx.db.patch(proposalId, {
    subtotal,
    vatTotal,
    total: roundMoney(subtotal + vatTotal),
    updatedAt: Date.now(),
  });
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function lineTotals(quantity: number, unitPrice: number, vatRate?: number) {
  const lineSubtotal = roundMoney(quantity * unitPrice);
  const lineVatTotal = roundMoney(lineSubtotal * ((vatRate ?? 0) / 100));

  return {
    lineSubtotal,
    lineVatTotal,
    lineTotal: roundMoney(lineSubtotal + lineVatTotal),
  };
}

function formatAmount(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
}

export const listByProvider = query({
  args: {
    providerId: v.id("providers"),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("proposals")
      .withIndex("by_provider", (q) => q.eq("providerId", args.providerId))
      .order("desc")
      .collect();
  },
});

export const createDraft = mutation({
  args: {
    providerId: v.id("providers"),
    clientId: v.id("clients"),
    title: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const provider = await ctx.db.get(args.providerId);
    const client = await ctx.db.get(args.clientId);

    if (!provider || !client) {
      throw new Error("Provider or client not found");
    }

    const now = Date.now();
    const proposalId = await ctx.db.insert("proposals", {
      providerId: args.providerId,
      clientId: args.clientId,
      title: args.title ?? `Proposal for ${client.name}`,
      status: "draft",
      currency: provider.currency,
      vatRate: provider.vatRate,
      subtotal: 0,
      vatTotal: 0,
      total: 0,
      terms: provider.proposalTerms,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(args.providerId, {
      activeProposalId: proposalId,
      updatedAt: now,
    });

    return proposalId;
  },
});

export const createDraftFromWhatsApp = internalMutation({
  args: {
    providerId: v.id("providers"),
    clientId: v.id("clients"),
  },
  handler: async (ctx, args) => {
    const provider = await ctx.db.get(args.providerId);
    const client = await ctx.db.get(args.clientId);

    if (!provider || !client) {
      throw new Error("Provider or client not found");
    }

    const now = Date.now();
    const proposalId = await ctx.db.insert("proposals", {
      providerId: args.providerId,
      clientId: args.clientId,
      title: `Proposal for ${client.name}`,
      status: "draft",
      currency: provider.currency,
      vatRate: provider.vatRate,
      subtotal: 0,
      vatTotal: 0,
      total: 0,
      terms: provider.proposalTerms,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(args.providerId, {
      activeProposalId: proposalId,
      updatedAt: now,
    });

    return {
      proposalId,
      clientName: client.name,
    };
  },
});

export const addItemToActiveProposal = internalMutation({
  args: {
    providerId: v.id("providers"),
    description: v.string(),
    quantity: v.number(),
    unit: v.string(),
    unitPrice: v.number(),
  },
  handler: async (ctx, args) => {
    const provider = await ctx.db.get(args.providerId);

    if (!provider?.activeProposalId) {
      return {
        ok: false,
        reason: "No active proposal. Send `proposal for Client Name` first.",
      };
    }

    const proposal = await ctx.db.get(provider.activeProposalId);
    if (!proposal || proposal.status !== "draft") {
      return {
        ok: false,
        reason: "The active proposal is not editable. Start a new proposal.",
      };
    }

    const now = Date.now();
    const totals = lineTotals(args.quantity, args.unitPrice, proposal.vatRate);

    await ctx.db.insert("proposalItems", {
      proposalId: provider.activeProposalId,
      providerId: args.providerId,
      description: args.description,
      quantity: args.quantity,
      unit: args.unit,
      unitPrice: args.unitPrice,
      vatRate: proposal.vatRate,
      ...totals,
      createdAt: now,
      updatedAt: now,
    });

    await recalculateProposal(ctx, provider.activeProposalId);

    return {
      ok: true,
      description: args.description,
      lineTotal: totals.lineTotal,
      currency: proposal.currency,
    };
  },
});

export const setVatForActiveProposal = internalMutation({
  args: {
    providerId: v.id("providers"),
    vatRate: v.number(),
  },
  handler: async (ctx, args) => {
    const provider = await ctx.db.get(args.providerId);

    if (!provider?.activeProposalId) {
      return {
        ok: false,
        reason: "No active proposal. Send `proposal for Client Name` first.",
      };
    }

    const proposalId = provider.activeProposalId;
    const items = await ctx.db
      .query("proposalItems")
      .withIndex("by_proposal", (q) => q.eq("proposalId", proposalId))
      .collect();

    for (const item of items) {
      const totals = lineTotals(item.quantity, item.unitPrice, args.vatRate);
      await ctx.db.patch(item._id, {
        vatRate: args.vatRate,
        ...totals,
        updatedAt: Date.now(),
      });
    }

    await ctx.db.patch(proposalId, {
      vatRate: args.vatRate,
      updatedAt: Date.now(),
    });
    await recalculateProposal(ctx, proposalId);

    return {
      ok: true,
      vatRate: args.vatRate,
    };
  },
});

export const generateActiveProposalSummary = internalMutation({
  args: {
    providerId: v.id("providers"),
  },
  handler: async (ctx, args) => {
    const provider = await ctx.db.get(args.providerId);

    if (!provider?.activeProposalId) {
      return {
        ok: false,
        reason: "No active proposal. Send `proposal for Client Name` first.",
      };
    }

    const proposal = await ctx.db.get(provider.activeProposalId);
    if (!proposal) {
      return {
        ok: false,
        reason: "Proposal not found.",
      };
    }

    const client = await ctx.db.get(proposal.clientId);
    const items = await ctx.db
      .query("proposalItems")
      .withIndex("by_proposal", (q) => q.eq("proposalId", proposal._id))
      .collect();

    if (items.length === 0) {
      return {
        ok: false,
        reason: "Add at least one item before generating a proposal.",
      };
    }

    await ctx.db.patch(proposal._id, {
      status: "generated",
      generatedAt: Date.now(),
      updatedAt: Date.now(),
    });

    const lines = items.map((item) => {
      return `- ${item.description}: ${item.quantity} ${item.unit} x ${formatAmount(
        item.unitPrice,
        proposal.currency,
      )} = ${formatAmount(item.lineTotal, proposal.currency)}`;
    });

    return {
      ok: true,
      body: [
        `${proposal.title}`,
        client ? `Client: ${client.name}` : undefined,
        "",
        ...lines,
        "",
        `Subtotal: ${formatAmount(proposal.subtotal, proposal.currency)}`,
        `VAT: ${formatAmount(proposal.vatTotal, proposal.currency)}`,
        `Total: ${formatAmount(proposal.total, proposal.currency)}`,
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    };
  },
});
