import { v } from "convex/values";
import { action, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { renderProposalHtml } from "./lib/proposalHtml";

export const getProposalDocument = internalQuery({
  args: {
    proposalId: v.id("proposals"),
  },
  handler: async (ctx, args) => {
    const proposal = await ctx.db.get(args.proposalId);
    if (!proposal) {
      throw new Error("Proposal not found");
    }

    const [provider, client, items] = await Promise.all([
      ctx.db.get(proposal.providerId),
      ctx.db.get(proposal.clientId),
      ctx.db
        .query("proposalItems")
        .withIndex("by_proposal", (q) => q.eq("proposalId", args.proposalId))
        .collect(),
    ]);

    if (!provider || !client) {
      throw new Error("Provider or client not found");
    }

    return {
      provider,
      client,
      proposal,
      items,
    };
  },
});

export const renderProposalPreviewHtml = action({
  args: {
    proposalId: v.id("proposals"),
  },
  handler: async (ctx, args) => {
    const document = await ctx.runQuery(
      internal.proposalArtifacts.getProposalDocument,
      {
        proposalId: args.proposalId,
      },
    );

    return renderProposalHtml(document);
  },
});
