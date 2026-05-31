export function normalizeSearchText(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizePhone(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const leadingPlus = trimmed.startsWith("+") ? "+" : "";
  const digits = trimmed.replace(/[^\d]/g, "");
  return digits ? `${leadingPlus}${digits}` : undefined;
}

export function parsePercent(value: string) {
  const match = value.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) {
    return undefined;
  }

  return Number(match[1].replace(",", "."));
}

export function parseClientCommand(body: string) {
  const match = body.match(/^(?:new\s+client|client)\s*:\s*(.+)$/i);
  if (!match) {
    return null;
  }

  const parts = match[1]
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return null;
  }

  const [name, phone, address, email] = parts;
  return {
    name,
    phone: normalizePhone(phone),
    address,
    email: email?.includes("@") ? email : undefined,
  };
}

export function parseProposalCommand(body: string) {
  const match = body.match(/^proposal\s+for\s+(.+)$/i);
  if (!match) {
    return null;
  }

  return {
    clientName: normalizeSearchText(match[1]),
  };
}

export function parseItemCommand(body: string) {
  const match = body.match(/^(?:add\s+item|item)\s*:\s*(.+)$/i);
  if (!match) {
    return null;
  }

  const parts = match[1]
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length < 4) {
    return null;
  }

  const [description, quantity, unit, unitPrice] = parts;
  const parsedQuantity = Number(quantity.replace(",", "."));
  const parsedUnitPrice = Number(
    unitPrice.replace(/[^\d,.-]/g, "").replace(",", "."),
  );

  if (!Number.isFinite(parsedQuantity) || !Number.isFinite(parsedUnitPrice)) {
    return null;
  }

  return {
    description,
    quantity: parsedQuantity,
    unit,
    unitPrice: parsedUnitPrice,
  };
}
