import { NextRequest, NextResponse } from "next/server";
import { verifyPayFastItn } from "@/lib/payfast";
import {
  confirmBookingFromPayFast,
  getBookingById,
  getWhatsAppThreadState,
} from "@/lib/booking-service";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { formatZar } from "@/lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Hardened PayFast ITN (Instant Transaction Notification) Webhook.
 * Strictly server-verified: checks MD5 signature, merchant ID, expected amount,
 * and remote /eng/query/validate before hard-locking the booking.
 */
export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    const searchParams = new URLSearchParams(rawText);
    const entries = Array.from(searchParams.entries());
    const dataMap = Object.fromEntries(entries);

    const bookingId = dataMap.custom_str1 ?? "";
    const existing = bookingId ? await getBookingById(bookingId) : null;

    const paymentMode = (dataMap.custom_str3 ?? "DEPOSIT").toUpperCase();
    const expectedAmountCents = existing
      ? paymentMode === "FULL"
        ? existing.totalCents
        : existing.depositRequiredCents
      : undefined;

    const verified = await verifyPayFastItn({
      rawFormEntries: entries,
      expectedAmountCents,
    });

    if (!verified.valid) {
      console.warn("[PayFast ITN Rejected]", verified.reason, {
        ref: verified.paymentReference,
      });
      return NextResponse.json({ error: verified.reason }, { status: 400 });
    }

    if (verified.paymentStatus !== "COMPLETE") {
      return NextResponse.json({ ok: true, status: verified.paymentStatus });
    }

    const confirmed = await confirmBookingFromPayFast({
      bookingId: verified.bookingId,
      paymentReference: verified.paymentReference,
      payfastPaymentId: verified.payfastPaymentId,
      amountGrossCents: verified.amountGrossCents,
      rawPayload: dataMap,
    });

    // If client messaged on WhatsApp within the free 24h window, send an instant free confirmation!
    if (confirmed && confirmed.client.phoneE164) {
      const thread = await getWhatsAppThreadState(confirmed.client.phoneE164);
      if (thread.withinFree24hWindow) {
        await sendWhatsAppText(
          confirmed.client.phoneE164,
          `Payment received (${formatZar(verified.amountGrossCents)})! 🎉\n\nYour booking *${confirmed.referenceCode}* for *${confirmed.service.name}* is now CONFIRMED & hard-locked. Balance due at salon: ${formatZar(confirmed.balanceDueCents)}.`
        ).catch((err) => console.error("[WhatsApp Confirm Notify Error]", err));
      }
    }

    return NextResponse.json({ ok: true, confirmed: Boolean(confirmed) });
  } catch (err) {
    console.error("[PayFast ITN Error]", err);
    return NextResponse.json({ error: "Internal ITN error" }, { status: 500 });
  }
}
