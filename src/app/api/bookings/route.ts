import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSoftLockBooking } from "@/lib/booking-service";

export const dynamic = "force-dynamic";

const createBookingSchema = z.object({
  serviceId: z.string().min(1),
  addonIds: z.array(z.string()).optional(),
  startIso: z.string().min(1),
  clientName: z.string().min(2, "Please enter your name"),
  clientPhone: z.string().min(8, "Please enter a valid WhatsApp number"),
  clientEmail: z.string().email().optional().or(z.literal("")),
  promoCode: z.string().optional(),
  clientNotes: z.string().max(500).optional(),
  source: z.enum(["WEB", "WHATSAPP", "ADMIN"]).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid booking details" },
        { status: 400 }
      );
    }

    const result = await createSoftLockBooking({
      ...parsed.data,
      clientEmail: parsed.data.clientEmail || null,
      source: parsed.data.source ?? "WEB",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create booking" },
      { status: 400 }
    );
  }
}
