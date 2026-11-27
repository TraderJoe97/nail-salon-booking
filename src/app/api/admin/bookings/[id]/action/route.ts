import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/auth";
import {
  approveOrDeclineBooking,
  cancelOrMarkNoShow,
  getWhatsAppThreadState,
} from "@/lib/booking-service";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { formatZar } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["APPROVE", "DECLINE", "CANCEL", "NO_SHOW"]),
  approvedAmountCents: z.number().int().nonnegative().optional(),
  adminNotes: z.string().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireAdminSession();
  if (!session.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid admin action" }, { status: 400 });
    }

    let updated;
    if (parsed.data.action === "APPROVE" || parsed.data.action === "DECLINE") {
      updated = await approveOrDeclineBooking({
        bookingId: id,
        decision: parsed.data.action,
        approvedAmountCents: parsed.data.approvedAmountCents,
        adminNotes: parsed.data.adminNotes,
      });

      // Strictly $0 rule: auto-send WhatsApp confirmation ONLY if client is inside free 24h window!
      if (updated.client.phoneE164) {
        const thread = await getWhatsAppThreadState(updated.client.phoneE164);
        if (thread.withinFree24hWindow) {
          const msg =
            parsed.data.action === "APPROVE"
              ? `Payment verified! ✨ Your booking *${updated.referenceCode}* (${updated.service.name}) is now CONFIRMED & hard-locked. Balance due at salon: ${formatZar(updated.balanceDueCents)}.`
              : `Hi ${updated.client.name}, your pending booking *${updated.referenceCode}* could not be approved. Please reply if you'd like to rebook.`;
          await sendWhatsAppText(updated.client.phoneE164, msg).catch(() => null);
        }
      }
    } else {
      updated = await cancelOrMarkNoShow({
        bookingId: id,
        outcome: parsed.data.action === "NO_SHOW" ? "NO_SHOW" : "CANCELLED",
      });
    }

    return NextResponse.json({ booking: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Action failed" },
      { status: 400 }
    );
  }
}
