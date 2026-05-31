# client.guru

WhatsApp-first CRM and proposal assistant for local service providers.

The first product wedge is simple: a painter, electrician, plumber, cleaner, or installer can save customers and generate a professional proposal from WhatsApp.

## MVP scope

- WhatsApp webhook hosted by Convex HTTP actions.
- Provider profile memory: company name, service type, default VAT, currency, proposal terms.
- Client records: name, phone, email, address, notes.
- Proposal records: line items, subtotal, VAT, total, status.
- Chat-driven commands for onboarding, adding clients, drafting proposals, and generating proposal summaries.
- PDF generation is scaffolded as a backend action boundary, but the first implementation returns a proposal summary until a PDF renderer is selected.

## Local setup

```bash
npm install
npm run dev
```

Then configure the WhatsApp webhook in Meta to point at:

```text
https://<your-convex-deployment>.convex.site/whatsapp
```

Use the same `WHATSAPP_VERIFY_TOKEN` value in Convex environment variables and in Meta's webhook setup.

## Convex environment variables

Set these in Convex:

```bash
npx convex env set WHATSAPP_VERIFY_TOKEN "your-secret"
npx convex env set WHATSAPP_ACCESS_TOKEN "your-meta-access-token"
npx convex env set WHATSAPP_PHONE_NUMBER_ID "your-phone-number-id"
npx convex env set DEFAULT_CURRENCY "EUR"
```

## Initial WhatsApp commands

```text
new client: Ana Silva, +351 900 000 000, Rua do Alecrim 10, ana@example.com
proposal for Ana Silva
add item: Wall painting, 80, sqm, 12
vat 23
generate proposal
```

The bot stores the customer, creates a draft proposal, adds line items, calculates VAT, and replies with a structured proposal summary.

## Architecture

- `convex/http.ts` exposes the WhatsApp webhook routes.
- `convex/whatsapp.ts` verifies Meta webhook setup, ingests inbound messages, and sends WhatsApp replies.
- `convex/schema.ts` defines the CRM and proposal data model.
- `convex/providers.ts`, `convex/clients.ts`, `convex/serviceItems.ts`, and `convex/proposals.ts` expose app-level functions for future clients.
