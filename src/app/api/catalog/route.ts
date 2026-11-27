import { NextResponse } from "next/server";
import { getSalonCatalog } from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const catalog = await getSalonCatalog();
    return NextResponse.json(catalog);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load catalog" },
      { status: 500 }
    );
  }
}
