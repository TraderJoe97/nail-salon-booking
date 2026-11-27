import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachEftProofOfPayment,
  getBookingByToken,
} from "@/lib/booking-service";
import { uploadImageToCloudinary } from "@/lib/cloudinary";

export const dynamic = "force-dynamic";

const popSchema = z.object({
  fileDataUri: z.string().startsWith("data:", "Please upload a valid image or PDF"),
  claimedAmountCents: z.number().int().positive().optional(),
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
        { error: "This 5-hour soft-lock has expired. Please book a new slot." },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = popSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid proof of payment file" },
        { status: 400 }
      );
    }

    const uploaded = await uploadImageToCloudinary({
      fileDataUri: parsed.data.fileDataUri,
      folder: "nail-salon/pop",
      publicIdPrefix: booking.referenceCode,
    });

    const updated = await attachEftProofOfPayment({
      bookingId: booking.id,
      popImageUrl: uploaded.secureUrl,
      claimedAmountCents: parsed.data.claimedAmountCents,
    });

    return NextResponse.json({ booking: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload proof of payment" },
      { status: 500 }
    );
  }
}
