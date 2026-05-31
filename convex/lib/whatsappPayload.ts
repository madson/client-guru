export type WhatsAppInboundMessage = {
  messageId?: string;
  fromPhoneNumber: string;
  displayName?: string;
  text: string;
};

type WhatsAppWebhookPayload = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        contacts?: Array<{
          wa_id?: string;
          profile?: {
            name?: string;
          };
        }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: {
            body?: string;
          };
        }>;
      };
    }>;
  }>;
};

export function extractInboundMessages(payload: WhatsAppWebhookPayload) {
  const messages: WhatsAppInboundMessage[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const contacts = value?.contacts ?? [];

      for (const message of value?.messages ?? []) {
        if (message.type !== "text" || !message.text?.body || !message.from) {
          continue;
        }

        const contact = contacts.find((item) => item.wa_id === message.from);

        messages.push({
          messageId: message.id,
          fromPhoneNumber: message.from,
          displayName: contact?.profile?.name,
          text: message.text.body,
        });
      }
    }
  }

  return messages;
}
