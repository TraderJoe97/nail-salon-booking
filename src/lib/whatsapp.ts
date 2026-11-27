import crypto from "node:crypto";
import { e164ToWhatsAppId } from "./phone";

/**
 * Official Meta WhatsApp Cloud API + WhatsApp Business App Coexistence Helper.
 * - Free user-initiated replies within 24h service window.
 * - Supports interactive buttons (up to 3), interactive list pickers, and media downloads (EFT PoP).
 * - Detects `smb_message_echoes` when the salon owner manually replies from her WhatsApp Business App,
 *   triggering automatic AI bot pause on that thread!
 */

const GRAPH_VERSION = "v22.0";

function getWhatsAppConfig() {
  return {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
    appSecret: process.env.WHATSAPP_APP_SECRET ?? "",
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? "salon_verify_token_change_me",
  };
}

export function isWhatsAppConfigured(): boolean {
  const cfg = getWhatsAppConfig();
  return Boolean(cfg.phoneNumberId && cfg.accessToken);
}

export function verifyMetaWebhookChallenge(
  mode: string | null,
  token: string | null,
  challenge: string | null
): string | null {
  const cfg = getWhatsAppConfig();
  if (mode === "subscribe" && token === cfg.verifyToken && challenge) {
    return challenge;
  }
  return null;
}

/**
 * Verifies X-Hub-Signature-256 header from Meta webhooks.
 */
export function verifyWhatsAppWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const { appSecret } = getWhatsAppConfig();
  if (!appSecret) {
    // Allow unsigned local testing only when WHATSAPP_APP_SECRET is unset in dev
    return process.env.NODE_ENV !== "production";
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const actualBuf = Buffer.from(signatureHeader);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

async function postToGraph(payload: Record<string, unknown>) {
  const { phoneNumberId, accessToken } = getWhatsAppConfig();
  if (!phoneNumberId || !accessToken) {
    console.info("[WhatsApp Dry-Run]", JSON.stringify(payload));
    return { dryRun: true, payload };
  }

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        ...payload,
      }),
    }
  );

  const json = await res.json();
  if (!res.ok) {
    console.error("[WhatsApp API Error]", res.status, json);
    throw new Error(`WhatsApp Cloud API error (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

export async function sendWhatsAppText(toE164: string, body: string) {
  return postToGraph({
    to: e164ToWhatsAppId(toE164),
    type: "text",
    text: { preview_url: true, body: body.slice(0, 4096) },
  });
}

export async function sendWhatsAppButtons(params: {
  toE164: string;
  body: string;
  footer?: string;
  buttons: Array<{ id: string; title: string }>;
}) {
  return postToGraph({
    to: e164ToWhatsAppId(params.toE164),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: params.body.slice(0, 1024) },
      ...(params.footer ? { footer: { text: params.footer.slice(0, 60) } } : {}),
      action: {
        buttons: params.buttons.slice(0, 3).map((b) => ({
          type: "reply",
          reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
        })),
      },
    },
  });
}

export async function sendWhatsAppList(params: {
  toE164: string;
  header?: string;
  body: string;
  footer?: string;
  buttonLabel: string;
  sections: Array<{
    title: string;
    rows: Array<{ id: string; title: string; description?: string }>;
  }>;
}) {
  return postToGraph({
    to: e164ToWhatsAppId(params.toE164),
    type: "interactive",
    interactive: {
      type: "list",
      ...(params.header ? { header: { type: "text", text: params.header.slice(0, 60) } } : {}),
      body: { text: params.body.slice(0, 1024) },
      ...(params.footer ? { footer: { text: params.footer.slice(0, 60) } } : {}),
      action: {
        button: params.buttonLabel.slice(0, 20),
        sections: params.sections.map((s) => ({
          title: s.title.slice(0, 24),
          rows: s.rows.slice(0, 10).map((r) => ({
            id: r.id.slice(0, 200),
            title: r.title.slice(0, 24),
            ...(r.description ? { description: r.description.slice(0, 72) } : {}),
          })),
        })),
      },
    },
  });
}

/**
 * Downloads a WhatsApp media file (e.g., EFT Proof-of-Payment screenshot or PDF) as a Buffer.
 */
export async function downloadWhatsAppMedia(mediaId: string): Promise<{
  buffer: Buffer;
  mimeType: string;
} | null> {
  const { accessToken } = getWhatsAppConfig();
  if (!accessToken) return null;

  const metaRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) return null;
  const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!metaJson.url) return null;

  const binRes = await fetch(metaJson.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!binRes.ok) return null;

  const arrayBuf = await binRes.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: metaJson.mime_type ?? "image/jpeg",
  };
}

export interface ParsedWhatsAppEvent {
  kind: "CLIENT_MESSAGE" | "OWNER_COEXISTENCE_ECHO";
  phoneE164: string;
  contactName?: string;
  messageId?: string;
  text?: string;
  interactiveId?: string;
  interactiveTitle?: string;
  mediaId?: string;
  mediaType?: "image" | "document";
  caption?: string;
}

/**
 * Extracts inbound client messages AND WhatsApp Business App Coexistence echoes (`smb_message_echoes`).
 */
export function parseWhatsAppWebhookEvents(body: unknown): ParsedWhatsAppEvent[] {
  const events: ParsedWhatsAppEvent[] = [];
  const root = body as {
    entry?: Array<{
      changes?: Array<{
        field?: string;
        value?: {
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<Record<string, unknown>>;
          message_echoes?: Array<Record<string, unknown>>;
        };
      }>;
    }>;
  };

  for (const entry of root?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      if (!value) continue;

      // 1. Coexistence Echo: Owner replied manually from her WhatsApp Business App on her phone!
      if (change.field === "smb_message_echoes" && Array.isArray(value.message_echoes)) {
        for (const echo of value.message_echoes) {
          const toDigits = String(echo.to ?? "").replace(/\D/g, "");
          if (toDigits) {
            events.push({
              kind: "OWNER_COEXISTENCE_ECHO",
              phoneE164: `+${toDigits}`,
              messageId: String(echo.id ?? ""),
            });
          }
        }
        continue;
      }

      // 2. Normal inbound client messages
      const contactsById = new Map<string, string>();
      for (const c of value.contacts ?? []) {
        if (c.wa_id && c.profile?.name) {
          contactsById.set(c.wa_id, c.profile.name);
        }
      }

      for (const msg of value.messages ?? []) {
        const fromDigits = String(msg.from ?? "").replace(/\D/g, "");
        if (!fromDigits) continue;
        const phoneE164 = `+${fromDigits}`;
        const contactName = contactsById.get(fromDigits);
        const type = String(msg.type ?? "");

        const event: ParsedWhatsAppEvent = {
          kind: "CLIENT_MESSAGE",
          phoneE164,
          contactName,
          messageId: String(msg.id ?? ""),
        };

        if (type === "text") {
          event.text = String((msg.text as { body?: string })?.body ?? "");
        } else if (type === "interactive") {
          const interactive = msg.interactive as {
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
          const reply = interactive?.button_reply ?? interactive?.list_reply;
          event.interactiveId = reply?.id;
          event.interactiveTitle = reply?.title;
          event.text = reply?.title ?? reply?.id;
        } else if (type === "image") {
          const img = msg.image as { id?: string; caption?: string };
          event.mediaId = img?.id;
          event.mediaType = "image";
          event.caption = img?.caption;
          event.text = img?.caption ?? "[Sent image]";
        } else if (type === "document") {
          const doc = msg.document as { id?: string; caption?: string };
          event.mediaId = doc?.id;
          event.mediaType = "document";
          event.caption = doc?.caption;
          event.text = doc?.caption ?? "[Sent document]";
        }

        events.push(event);
      }
    }
  }

  return events;
}
