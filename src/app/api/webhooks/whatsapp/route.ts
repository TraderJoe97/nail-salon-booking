import { NextRequest, NextResponse } from "next/server";
import {
  verifyMetaWebhookChallenge,
  verifyWhatsAppWebhookSignature,
  parseWhatsAppWebhookEvents,
} from "@/lib/whatsapp";
import { handleWhatsAppEvent } from "@/lib/whatsapp-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Meta Webhook Verification Handshake (GET)
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const challenge = verifyMetaWebhookChallenge(
    searchParams.get("hub.mode"),
    searchParams.get("hub.verify_token"),
    searchParams.get("hub.challenge")
  );
  if (challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * Meta WhatsApp Cloud API + Business App Coexistence Webhook Receiver (POST)
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyWhatsAppWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid Meta signature" }, { status: 401 });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = parseWhatsAppWebhookEvents(parsedBody);
  const results: Array<{ phone: string; action: string }> = [];

  for (const ev of events) {
    try {
      const outcome = await handleWhatsAppEvent(ev);
      results.push({ phone: ev.phoneE164, action: outcome.action });
    } catch (err) {
      console.error("[WhatsApp Webhook Error]", ev.phoneE164, err);
      results.push({ phone: ev.phoneE164, action: "ERROR" });
    }
  }

  return NextResponse.json({ received: true, processed: results });
}
