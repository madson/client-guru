import { httpRouter } from "convex/server";
import { handleWhatsAppEvent, verifyWhatsAppWebhook } from "./whatsapp";

const http = httpRouter();

http.route({
  path: "/whatsapp",
  method: "GET",
  handler: verifyWhatsAppWebhook,
});

http.route({
  path: "/whatsapp",
  method: "POST",
  handler: handleWhatsAppEvent,
});

export default http;
