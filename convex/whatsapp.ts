import { v } from "convex/values";
import {
  httpAction,
  internalAction,
  internalMutation,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  normalizeSearchText,
  parseClientCommand,
  parseItemCommand,
  parsePercent,
  parseProposalCommand,
} from "./lib/parsing";
import { extractInboundMessages } from "./lib/whatsappPayload";

const DEFAULT_CURRENCY = "EUR";

export const verifyWhatsAppWebhook = httpAction(async (_ctx, request) => {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (
    mode === "subscribe" &&
    token &&
    challenge &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new Response(challenge, {
      status: 200,
      headers: {
        "content-type": "text/plain",
      },
    });
  }

  return new Response("Forbidden", { status: 403 });
});

export const handleWhatsAppEvent = httpAction(async (ctx, request) => {
  const payload = await request.json();
  const messages = extractInboundMessages(payload);

  for (const message of messages) {
    const result = await ctx.runMutation(
      internal.whatsapp.processInboundMessage,
      {
        ...message,
        rawPayload: payload,
      },
    );

    if (!result.replyBody) {
      continue;
    }

    await ctx.runAction(internal.whatsapp.sendTextMessage, {
      toPhoneNumber: message.fromPhoneNumber,
      body: result.replyBody,
    });

    await ctx.runMutation(internal.whatsapp.recordOutboundMessage, {
      providerId: result.providerId,
      toPhoneNumber: message.fromPhoneNumber,
      body: result.replyBody,
    });
  }

  return new Response("ok", { status: 200 });
});

export const sendTextMessage = internalAction({
  args: {
    toPhoneNumber: v.string(),
    body: v.string(),
  },
  handler: async (_ctx, args) => {
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const graphApiVersion = process.env.WHATSAPP_GRAPH_API_VERSION ?? "v20.0";

    if (!accessToken || !phoneNumberId) {
      throw new Error("Missing WhatsApp environment variables");
    }

    const response = await fetch(
      `https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: args.toPhoneNumber,
          type: "text",
          text: {
            preview_url: false,
            body: args.body,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`WhatsApp send failed: ${response.status} ${errorBody}`);
    }
  },
});

export const processInboundMessage = internalMutation({
  args: {
    messageId: v.optional(v.string()),
    fromPhoneNumber: v.string(),
    displayName: v.optional(v.string()),
    text: v.string(),
    rawPayload: v.any(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const provider = await getOrCreateProvider(ctx, {
      whatsappPhoneNumber: args.fromPhoneNumber,
      displayName: args.displayName,
      now,
    });

    await ctx.db.insert("conversationMessages", {
      providerId: provider._id,
      whatsappMessageId: args.messageId,
      direction: "inbound",
      fromPhoneNumber: args.fromPhoneNumber,
      body: args.text,
      rawPayload: args.rawPayload,
      createdAt: now,
    });

    const replyBody = await routeMessage(ctx, provider._id, args.text);

    return {
      providerId: provider._id,
      replyBody,
    };
  },
});

export const recordOutboundMessage = internalMutation({
  args: {
    providerId: v.id("providers"),
    toPhoneNumber: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("conversationMessages", {
      providerId: args.providerId,
      direction: "outbound",
      fromPhoneNumber: "client.guru",
      toPhoneNumber: args.toPhoneNumber,
      body: args.body,
      createdAt: Date.now(),
    });
  },
});

async function getOrCreateProvider(
  ctx: MutationCtx,
  args: {
    whatsappPhoneNumber: string;
    displayName?: string;
    now: number;
  },
) {
  const existing = await ctx.db
    .query("providers")
    .withIndex("by_whatsapp_phone", (q) =>
      q.eq("whatsappPhoneNumber", args.whatsappPhoneNumber),
    )
    .unique();

  if (existing) {
    if (args.displayName && existing.displayName !== args.displayName) {
      await ctx.db.patch(existing._id, {
        displayName: args.displayName,
        updatedAt: args.now,
      });
    }

    return existing;
  }

  const providerId = await ctx.db.insert("providers", {
    whatsappPhoneNumber: args.whatsappPhoneNumber,
    displayName: args.displayName,
    currency: DEFAULT_CURRENCY,
    onboardingStatus: "new",
    onboardingStep: "business_name",
    createdAt: args.now,
    updatedAt: args.now,
  });

  const provider = await ctx.db.get(providerId);
  if (!provider) {
    throw new Error("Failed to create provider");
  }

  return provider;
}

async function routeMessage(
  ctx: MutationCtx,
  providerId: Id<"providers">,
  body: string,
) {
  const provider = await ctx.db.get(providerId);
  if (!provider) {
    throw new Error("Provider not found");
  }

  const text = body.trim();
  const lowerText = text.toLowerCase();

  if (provider.onboardingStatus !== "complete") {
    return await handleOnboardingMessage(ctx, providerId, text);
  }

  if (lowerText === "help" || lowerText === "menu") {
    return helpMessage();
  }

  const clientCommand = parseClientCommand(text);
  if (clientCommand) {
    const clientId = await upsertClient(ctx, {
      providerId,
      ...clientCommand,
    });

    return [
      `Saved client: ${clientCommand.name}`,
      `Client ID: ${clientId}`,
      "",
      `Next: send "proposal for ${clientCommand.name}"`,
    ].join("\n");
  }

  const proposalCommand = parseProposalCommand(text);
  if (proposalCommand) {
    const client = await ctx.db
      .query("clients")
      .withIndex("by_provider_search_name", (q) =>
        q
          .eq("providerId", providerId)
          .eq("searchName", proposalCommand.clientName),
      )
      .first();

    if (!client) {
      return `I could not find that client. Add them first with:\nnew client: Name, phone, address, email`;
    }

    const proposalId = await createDraftProposal(ctx, providerId, client._id);

    return [
      `Started a draft proposal for ${client.name}.`,
      `Proposal ID: ${proposalId}`,
      "",
      "Add items like:",
      "add item: Wall painting, 80, sqm, 12",
    ].join("\n");
  }

  const itemCommand = parseItemCommand(text);
  if (itemCommand) {
    return await addItemToActiveProposal(ctx, providerId, itemCommand);
  }

  if (lowerText.startsWith("vat ")) {
    const vatRate = parsePercent(text);
    if (vatRate === undefined) {
      return "I could not read the VAT rate. Try: vat 23";
    }

    return await setVatRate(ctx, providerId, vatRate);
  }

  if (lowerText === "generate proposal" || lowerText === "generate") {
    return await generateProposalSummary(ctx, providerId);
  }

  return ["I did not understand that yet.", "", helpMessage()].join("\n");
}

async function handleOnboardingMessage(
  ctx: MutationCtx,
  providerId: Id<"providers">,
  text: string,
) {
  const provider = await ctx.db.get(providerId);
  if (!provider) {
    throw new Error("Provider not found");
  }

  if (provider.onboardingStatus === "new") {
    await ctx.db.patch(providerId, {
      onboardingStatus: "in_progress",
      onboardingStep: "business_name",
      updatedAt: Date.now(),
    });

    return [
      "Welcome to client.guru.",
      "I will help you save clients and create proposals from WhatsApp.",
      "",
      "What is your company or trade name?",
    ].join("\n");
  }

  if (provider.onboardingStep === "business_name") {
    await ctx.db.patch(providerId, {
      businessName: text,
      onboardingStep: "service_category",
      updatedAt: Date.now(),
    });

    return "What service do you provide? Example: painting, electrical work, plumbing.";
  }

  if (provider.onboardingStep === "service_category") {
    await ctx.db.patch(providerId, {
      serviceCategory: text,
      onboardingStep: "vat_rate",
      updatedAt: Date.now(),
    });

    return "What VAT rate should proposals use by default? Reply with a number like 23, or 0 if you do not charge VAT.";
  }

  if (provider.onboardingStep === "vat_rate") {
    const vatRate = parsePercent(text);
    if (vatRate === undefined) {
      return "Please reply with a VAT number like 23, or 0 if you do not charge VAT.";
    }

    await ctx.db.patch(providerId, {
      vatRate,
      onboardingStatus: "complete",
      onboardingStep: undefined,
      updatedAt: Date.now(),
    });

    return [
      "Setup complete.",
      "",
      "Try adding your first client:",
      "new client: Ana Silva, +351 900 000 000, Rua do Alecrim 10, ana@example.com",
    ].join("\n");
  }

  await ctx.db.patch(providerId, {
    onboardingStep: "business_name",
    updatedAt: Date.now(),
  });

  return "Let us finish setup. What is your company or trade name?";
}

async function upsertClient(
  ctx: MutationCtx,
  args: {
    providerId: Id<"providers">;
    name: string;
    phone?: string;
    address?: string;
    email?: string;
  },
) {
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
      updatedAt: now,
    });

    return existing._id;
  }

  return await ctx.db.insert("clients", {
    providerId: args.providerId,
    name: args.name,
    searchName,
    phone: args.phone,
    whatsappPhoneNumber: args.phone,
    email: args.email,
    address: args.address,
    createdAt: now,
    updatedAt: now,
  });
}

async function createDraftProposal(
  ctx: MutationCtx,
  providerId: Id<"providers">,
  clientId: Id<"clients">,
) {
  const provider = await ctx.db.get(providerId);
  const client = await ctx.db.get(clientId);

  if (!provider || !client) {
    throw new Error("Provider or client not found");
  }

  const now = Date.now();
  const proposalId = await ctx.db.insert("proposals", {
    providerId,
    clientId,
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

  await ctx.db.patch(providerId, {
    activeProposalId: proposalId,
    updatedAt: now,
  });

  return proposalId;
}

async function addItemToActiveProposal(
  ctx: MutationCtx,
  providerId: Id<"providers">,
  args: {
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
  },
) {
  const provider = await ctx.db.get(providerId);
  if (!provider?.activeProposalId) {
    return "No active proposal. Send `proposal for Client Name` first.";
  }

  const proposal = await ctx.db.get(provider.activeProposalId);
  if (!proposal || proposal.status !== "draft") {
    return "The active proposal is not editable. Start a new proposal.";
  }

  const now = Date.now();
  const totals = calculateLineTotals(
    args.quantity,
    args.unitPrice,
    proposal.vatRate,
  );

  await ctx.db.insert("proposalItems", {
    proposalId: provider.activeProposalId,
    providerId,
    description: args.description,
    quantity: args.quantity,
    unit: args.unit,
    unitPrice: args.unitPrice,
    vatRate: proposal.vatRate,
    ...totals,
    createdAt: now,
    updatedAt: now,
  });

  const updatedProposal = await recalculateProposal(
    ctx,
    provider.activeProposalId,
  );

  return [
    `Added: ${args.description}`,
    `Line total: ${formatAmount(totals.lineTotal, proposal.currency)}`,
    `Proposal total: ${formatAmount(updatedProposal.total, proposal.currency)}`,
  ].join("\n");
}

async function setVatRate(
  ctx: MutationCtx,
  providerId: Id<"providers">,
  vatRate: number,
) {
  const provider = await ctx.db.get(providerId);
  if (!provider) {
    throw new Error("Provider not found");
  }

  await ctx.db.patch(providerId, {
    vatRate,
    updatedAt: Date.now(),
  });

  if (!provider.activeProposalId) {
    return `Default VAT updated to ${vatRate}%.`;
  }

  const items = await ctx.db
    .query("proposalItems")
    .withIndex("by_proposal", (q) =>
      q.eq("proposalId", provider.activeProposalId!),
    )
    .collect();

  for (const item of items) {
    await ctx.db.patch(item._id, {
      vatRate,
      ...calculateLineTotals(item.quantity, item.unitPrice, vatRate),
      updatedAt: Date.now(),
    });
  }

  await ctx.db.patch(provider.activeProposalId, {
    vatRate,
    updatedAt: Date.now(),
  });

  await recalculateProposal(ctx, provider.activeProposalId);

  return `VAT updated to ${vatRate}% for your active proposal.`;
}

async function generateProposalSummary(
  ctx: MutationCtx,
  providerId: Id<"providers">,
) {
  const provider = await ctx.db.get(providerId);
  if (!provider?.activeProposalId) {
    return "No active proposal. Send `proposal for Client Name` first.";
  }

  const proposal = await ctx.db.get(provider.activeProposalId);
  if (!proposal) {
    return "Proposal not found.";
  }

  const client = await ctx.db.get(proposal.clientId);
  const items = await ctx.db
    .query("proposalItems")
    .withIndex("by_proposal", (q) => q.eq("proposalId", proposal._id))
    .collect();

  if (items.length === 0) {
    return "Add at least one item before generating a proposal.";
  }

  await ctx.db.patch(proposal._id, {
    status: "generated",
    generatedAt: Date.now(),
    updatedAt: Date.now(),
  });

  const itemLines = items.map((item) => {
    return `- ${item.description}: ${item.quantity} ${item.unit} x ${formatAmount(
      item.unitPrice,
      proposal.currency,
    )} = ${formatAmount(item.lineTotal, proposal.currency)}`;
  });

  return [
    "Proposal generated.",
    "",
    proposal.title,
    client ? `Client: ${client.name}` : undefined,
    client?.address ? `Address: ${client.address}` : undefined,
    "",
    ...itemLines,
    "",
    `Subtotal: ${formatAmount(proposal.subtotal, proposal.currency)}`,
    `VAT: ${formatAmount(proposal.vatTotal, proposal.currency)}`,
    `Total: ${formatAmount(proposal.total, proposal.currency)}`,
    "",
    "PDF generation is the next backend step. For now this summary is ready to forward.",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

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
  const total = roundMoney(subtotal + vatTotal);

  await ctx.db.patch(proposalId, {
    subtotal,
    vatTotal,
    total,
    updatedAt: Date.now(),
  });

  return {
    subtotal,
    vatTotal,
    total,
  };
}

function calculateLineTotals(
  quantity: number,
  unitPrice: number,
  vatRate?: number,
) {
  const lineSubtotal = roundMoney(quantity * unitPrice);
  const lineVatTotal = roundMoney(lineSubtotal * ((vatRate ?? 0) / 100));

  return {
    lineSubtotal,
    lineVatTotal,
    lineTotal: roundMoney(lineSubtotal + lineVatTotal),
  };
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function formatAmount(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
}

function helpMessage() {
  return [
    "Available commands:",
    "new client: Name, phone, address, email",
    "proposal for Client Name",
    "add item: Description, quantity, unit, unit price",
    "vat 23",
    "generate proposal",
  ].join("\n");
}
