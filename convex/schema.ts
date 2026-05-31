import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  providers: defineTable({
    whatsappPhoneNumber: v.string(),
    displayName: v.optional(v.string()),
    businessName: v.optional(v.string()),
    serviceCategory: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    taxId: v.optional(v.string()),
    vatRate: v.optional(v.number()),
    currency: v.string(),
    proposalTerms: v.optional(v.string()),
    onboardingStatus: v.union(
      v.literal("new"),
      v.literal("in_progress"),
      v.literal("complete"),
    ),
    onboardingStep: v.optional(
      v.union(
        v.literal("business_name"),
        v.literal("service_category"),
        v.literal("vat_rate"),
      ),
    ),
    activeProposalId: v.optional(v.id("proposals")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_whatsapp_phone", ["whatsappPhoneNumber"])
    .index("by_onboarding_status", ["onboardingStatus"]),

  clients: defineTable({
    providerId: v.id("providers"),
    name: v.string(),
    searchName: v.string(),
    phone: v.optional(v.string()),
    whatsappPhoneNumber: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_provider", ["providerId"])
    .index("by_provider_search_name", ["providerId", "searchName"])
    .index("by_provider_phone", ["providerId", "phone"]),

  serviceItems: defineTable({
    providerId: v.id("providers"),
    name: v.string(),
    searchName: v.string(),
    unit: v.string(),
    unitPrice: v.number(),
    vatRate: v.optional(v.number()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_provider", ["providerId"])
    .index("by_provider_search_name", ["providerId", "searchName"]),

  proposals: defineTable({
    providerId: v.id("providers"),
    clientId: v.id("clients"),
    title: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("generated"),
      v.literal("sent"),
      v.literal("accepted"),
      v.literal("declined"),
    ),
    currency: v.string(),
    vatRate: v.optional(v.number()),
    subtotal: v.number(),
    vatTotal: v.number(),
    total: v.number(),
    validUntil: v.optional(v.number()),
    notes: v.optional(v.string()),
    terms: v.optional(v.string()),
    pdfStorageId: v.optional(v.id("_storage")),
    createdAt: v.number(),
    updatedAt: v.number(),
    generatedAt: v.optional(v.number()),
  })
    .index("by_provider", ["providerId"])
    .index("by_client", ["clientId"])
    .index("by_provider_status", ["providerId", "status"]),

  proposalItems: defineTable({
    proposalId: v.id("proposals"),
    providerId: v.id("providers"),
    description: v.string(),
    quantity: v.number(),
    unit: v.string(),
    unitPrice: v.number(),
    vatRate: v.optional(v.number()),
    lineSubtotal: v.number(),
    lineVatTotal: v.number(),
    lineTotal: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_proposal", ["proposalId"])
    .index("by_provider", ["providerId"]),

  conversationMessages: defineTable({
    providerId: v.id("providers"),
    whatsappMessageId: v.optional(v.string()),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    fromPhoneNumber: v.string(),
    toPhoneNumber: v.optional(v.string()),
    body: v.string(),
    rawPayload: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_provider", ["providerId"])
    .index("by_provider_created_at", ["providerId", "createdAt"]),
});
