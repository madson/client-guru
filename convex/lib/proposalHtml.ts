type ProposalDocument = {
  provider: {
    businessName?: string;
    serviceCategory?: string;
    phone?: string;
    email?: string;
    address?: string;
    taxId?: string;
  };
  client: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
  };
  proposal: {
    title: string;
    currency: string;
    subtotal: number;
    vatTotal: number;
    total: number;
    notes?: string;
    terms?: string;
  };
  items: Array<{
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    lineSubtotal: number;
    lineVatTotal: number;
    lineTotal: number;
  }>;
};

export function renderProposalHtml(document: ProposalDocument) {
  const { provider, client, proposal, items } = document;
  const providerName = provider.businessName ?? "Service Provider";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(proposal.title)}</title>
    <style>
      body {
        color: #111827;
        font-family: Arial, sans-serif;
        font-size: 14px;
        line-height: 1.5;
        margin: 48px;
      }

      header {
        border-bottom: 2px solid #111827;
        display: flex;
        justify-content: space-between;
        padding-bottom: 24px;
      }

      h1 {
        font-size: 28px;
        margin: 0 0 8px;
      }

      h2 {
        font-size: 16px;
        margin: 32px 0 8px;
      }

      table {
        border-collapse: collapse;
        margin-top: 16px;
        width: 100%;
      }

      th,
      td {
        border-bottom: 1px solid #e5e7eb;
        padding: 10px 8px;
        text-align: left;
      }

      th {
        background: #f9fafb;
        font-size: 12px;
        text-transform: uppercase;
      }

      .amount {
        text-align: right;
        white-space: nowrap;
      }

      .totals {
        margin-left: auto;
        margin-top: 24px;
        width: 280px;
      }

      .total {
        font-size: 18px;
        font-weight: 700;
      }
    </style>
  </head>
  <body>
    <header>
      <section>
        <h1>${escapeHtml(proposal.title)}</h1>
        <strong>${escapeHtml(providerName)}</strong>
        ${optionalLine(provider.serviceCategory)}
        ${optionalLine(provider.address)}
        ${optionalLine(provider.phone)}
        ${optionalLine(provider.email)}
        ${optionalLine(provider.taxId ? `Tax ID: ${provider.taxId}` : undefined)}
      </section>
      <section>
        <h2>Client</h2>
        <strong>${escapeHtml(client.name)}</strong>
        ${optionalLine(client.address)}
        ${optionalLine(client.phone)}
        ${optionalLine(client.email)}
      </section>
    </header>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Qty</th>
          <th>Unit</th>
          <th class="amount">Unit price</th>
          <th class="amount">Total</th>
        </tr>
      </thead>
      <tbody>
        ${items
          .map(
            (item) => `<tr>
          <td>${escapeHtml(item.description)}</td>
          <td>${item.quantity}</td>
          <td>${escapeHtml(item.unit)}</td>
          <td class="amount">${formatAmount(item.unitPrice, proposal.currency)}</td>
          <td class="amount">${formatAmount(item.lineTotal, proposal.currency)}</td>
        </tr>`,
          )
          .join("")}
      </tbody>
    </table>

    <section class="totals">
      <table>
        <tr>
          <td>Subtotal</td>
          <td class="amount">${formatAmount(proposal.subtotal, proposal.currency)}</td>
        </tr>
        <tr>
          <td>VAT</td>
          <td class="amount">${formatAmount(proposal.vatTotal, proposal.currency)}</td>
        </tr>
        <tr class="total">
          <td>Total</td>
          <td class="amount">${formatAmount(proposal.total, proposal.currency)}</td>
        </tr>
      </table>
    </section>

    ${proposal.notes ? `<h2>Notes</h2><p>${escapeHtml(proposal.notes)}</p>` : ""}
    ${proposal.terms ? `<h2>Terms</h2><p>${escapeHtml(proposal.terms)}</p>` : ""}
  </body>
</html>`;
}

function optionalLine(value?: string) {
  return value ? `<div>${escapeHtml(value)}</div>` : "";
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatAmount(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${escapeHtml(currency)}`;
}
