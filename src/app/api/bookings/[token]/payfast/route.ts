import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBookingByToken } from "@/lib/booking-service";
import { createPayFastCheckoutPayload } from "@/lib/payfast";

export const dynamic = "force-dynamic";

const payfastRequestSchema = z.object({
  paymentMode: z.enum(["DEPOSIT", "FULL"]).default("DEPOSIT"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const booking = await getBookingByToken(token);
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
    if (booking.isExpiredSoftLock || booking.status === "EXPIRED") {
      return NextResponse.json(
        { error: "This 5-hour soft-lock has expired. Please create a fresh booking." },
        { status: 409 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = payfastRequestSchema.safeParse(body);
    const paymentMode = parsed.success ? parsed.data.paymentMode : "DEPOSIT";

    const amountCents =
      paymentMode === "FULL" ? booking.balanceDueCents : booking.depositRequiredCents;

    const proto = req.headers.get("x-forwarded-proto") ?? "http";
    const host = req.headers.get("host") ?? "localhost:3000";
    const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`;

    const paymentReference = `${booking.referenceCode}-PF-${Date.now().toString().slice(-5)}`;

    const payload = createPayFastCheckoutPayload({
      paymentReference,
      bookingId: booking.id,
      manageToken: booking.manageToken,
      paymentMode,
      amountCents,
      itemName: `${booking.service.name} (${paymentMode === "FULL" ? "Full Payment" : "Deposit"})`,
      itemDescription: `Nail booking ${booking.referenceCode} — non-refundable no-show fee applies.`,
      clientName: booking.client.name,
      clientEmail: booking.client.email,
      clientPhoneE164: booking.client.phoneE164,
      appBaseUrl,
    });

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initiate PayFast" },
      { status: 500 }
    );
  }
}
