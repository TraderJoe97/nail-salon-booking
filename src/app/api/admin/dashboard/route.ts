import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth";
import { getAdminDashboardSummary } from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireAdminSession();
  if (!session.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await getAdminDashboardSummary();
    return NextResponse.json({
      ...summary,
      adminEmail: session.email,
      authDemoMode: Boolean(session.demoMode),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard" },
      { status: 500 }
    );
  }
}
