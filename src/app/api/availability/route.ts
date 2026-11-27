import { NextRequest, NextResponse } from "next/server";
import { getAvailableSlotsForDate } from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateYmd = searchParams.get("date");
    const serviceId = searchParams.get("serviceId");
    const addonIdsParam = searchParams.get("addonIds") ?? "";
    const excludeBookingId = searchParams.get("excludeBookingId") ?? undefined;

    if (!dateYmd || !/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
      return NextResponse.json(
        { error: "Missing or invalid date (expected YYYY-MM-DD)" },
        { status: 400 }
      );
    }
    if (!serviceId) {
      return NextResponse.json({ error: "Missing serviceId" }, { status: 400 });
    }

    const addonIds = addonIdsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const data = await getAvailableSlotsForDate({
      dateYmd,
      serviceId,
      addonIds,
      excludeBookingId,
    });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Availability lookup failed" },
      { status: 400 }
    );
  }
}
