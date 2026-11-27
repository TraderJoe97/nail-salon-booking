import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getBookingByToken,
  getSalonCatalog,
  rescheduleBookingByToken,
} from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const [booking, catalog] = await Promise.all([
    getBookingByToken(token),
    getSalonCatalog(),
  ]);

  if (!booking) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  return NextResponse.json({ booking, settings: catalog.settings });
}

const rescheduleSchema = z.object({
  newStartIso: z.string().min(1),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = await req.json();
    const parsed = rescheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid start time" }, { status: 400 });
    }

    const updated = await rescheduleBookingByToken({
      manageToken: token,
      newStartIso: parsed.data.newStartIso,
    });
    return NextResponse.json({ booking: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not reschedule booking" },
      { status: 400 }
    );
  }
}
