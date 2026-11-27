"use client";

import { useEffect, useState, useCallback, use } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  Loader2,
  MessageCircle,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { formatZar } from "@/lib/pricing";

interface BookingResponse {
  booking: {
    id: string;
    referenceCode: string;
    manageToken: string;
    status: string;
    startAt: string;
    endAt: string;
    softLockExpiresAt: string | null;
    isExpiredSoftLock: boolean;
    service: { name: string; durationMinutes: number; priceCents: number };
    addons: Array<{ id: string; name: string; durationMinutes: number; priceCents: number }>;
    client: { name: string; phoneE164: string };
    totalCents: number;
    depositRequiredCents: number;
    nonRefundableCents: number;
    amountPaidCents: number;
    balanceDueCents: number;
    refundDueCents: number;
    popImageUrl: string | null;
  };
  settings: {
    salonName: string;
    eftBankName: string;
    eftAccountHolder: string;
    eftAccountNumber: string;
    eftBranchCode: string;
    whatsappPhoneE164: string;
    rescheduleCutoffHours: number;
  };
}

export default function ManageBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [data, setData] = useState<BookingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [payMode, setPayMode] = useState<"DEPOSIT" | "FULL">("DEPOSIT");
  const [busyPayFast, setBusyPayFast] = useState(false);
  const [uploadingPop, setUploadingPop] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBooking = useCallback(async () => {
    const res = await fetch(`/api/bookings/${encodeURIComponent(token)}`);
    if (!res.ok) {
      setError("We could not find a booking for this link.");
      setLoading(false);
      return;
    }
    const json = (await res.json()) as BookingResponse;
    setData(json);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);

  async function handlePayFastCheckout() {
    setBusyPayFast(true);
    setError(null);
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(token)}/payfast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMode: payMode }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Failed to initiate PayFast checkout.");
        setBusyPayFast(false);
        return;
      }

      // Dynamically submit signed POST form directly to PayFast
      const form = document.createElement("form");
      form.method = "POST";
      form.action = payload.processUrl;
      for (const [k, v] of Object.entries(payload.fields as Record<string, string>)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = k;
        input.value = v;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch {
      setError("Could not reach PayFast checkout.");
      setBusyPayFast(false);
    }
  }

  async function handlePopUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPop(true);
    setError(null);
    setFeedback(null);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const fileDataUri = String(reader.result ?? "");
        const res = await fetch(`/api/bookings/${encodeURIComponent(token)}/pop`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileDataUri }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error ?? "Upload failed.");
        } else {
          setFeedback(
            "Proof of Payment uploaded! Our nail tech has been notified to verify & hard-lock your booking."
          );
          await loadBooking();
        }
      } catch {
        setError("Network error uploading proof of payment.");
      } finally {
        setUploadingPop(false);
      }
    };
    reader.readAsDataURL(file);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#9e4f5e]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <p className="text-base font-semibold text-[#231b1c]">{error ?? "Booking not found"}</p>
        <Link href="/book" className="mt-4 inline-block text-sm font-semibold text-[#9e4f5e]">
          Book a new appointment →
        </Link>
      </div>
    );
  }

  const { booking, settings } = data;
  const startFormatted = new Date(booking.startAt).toLocaleString("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const waNumber = settings.whatsappPhoneE164.replace(/\D/g, "");
  const waPopLink = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Hi! Sending my EFT Proof of Payment for booking ${booking.referenceCode} (${booking.client.name}).`
  )}`;

  const needsPayment =
    (booking.status === "PENDING_PAYMENT" || booking.status === "PENDING_APPROVAL") &&
    !booking.isExpiredSoftLock;

  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Status Banner */}
        <div className="rounded-3xl border border-[#eadfe1] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#9e4f5e]">
              Ref: {booking.referenceCode}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                booking.status === "CONFIRMED"
                  ? "bg-emerald-50 text-emerald-700"
                  : booking.isExpiredSoftLock || booking.status === "EXPIRED"
                    ? "bg-red-50 text-red-700"
                    : "bg-amber-50 text-amber-800"
              }`}
            >
              {booking.status === "CONFIRMED" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              {booking.isExpiredSoftLock
                ? "SOFT-LOCK EXPIRED"
                : booking.status.replace("_", " ")}
            </span>
          </div>

          <h1 className="font-serif-editorial mt-3 text-3xl font-semibold text-[#231b1c]">
            {booking.service.name}
          </h1>
          <p className="mt-1 text-sm text-[#6c5b5e]">
            {startFormatted} · Booked for {booking.client.name}
          </p>

          {booking.addons.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {booking.addons.map((a) => (
                <span
                  key={a.id}
                  className="rounded-full bg-[#faf7f5] px-2.5 py-1 text-xs text-[#6c5b5e]"
                >
                  + {a.name} ({formatZar(a.priceCents)})
                </span>
              ))}
            </div>
          )}

          {booking.softLockExpiresAt && needsPayment && (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Your slot is soft-locked until{" "}
                <strong>
                  {new Date(booking.softLockExpiresAt).toLocaleTimeString("en-ZA", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </strong>
                . Pay via PayFast (instant confirm) or upload EFT Proof of Payment to hard-lock.
              </span>
            </div>
          )}

          {/* Transparent ZAR Ledger */}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#eadfe1] pt-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-[#6c5b5e]">Total</p>
              <p className="font-bold text-[#231b1c]">{formatZar(booking.totalCents)}</p>
            </div>
            <div>
              <p className="text-xs text-[#6c5b5e]">Min Deposit</p>
              <p className="font-bold text-[#9e4f5e]">
                {formatZar(booking.depositRequiredCents)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6c5b5e]">Paid So Far</p>
              <p className="font-bold text-emerald-700">{formatZar(booking.amountPaidCents)}</p>
            </div>
            <div>
              <p className="text-xs text-[#6c5b5e]">Balance at Salon</p>
              <p className="font-bold text-[#231b1c]">{formatZar(booking.balanceDueCents)}</p>
            </div>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#6c5b5e]">
            <ShieldAlert className="h-3.5 w-3.5 text-[#9e4f5e]" />
            Non-refundable no-show / late-cancel fee ({`<${settings.rescheduleCutoffHours}h`}):{" "}
            {formatZar(booking.nonRefundableCents)}. Any overpayment above this is refundable.
          </p>
        </div>

        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Payment Options (PayFast Instant OR EFT + PoP Upload) */}
        {needsPayment && (
          <div className="grid gap-5 md:grid-cols-2">
            {/* Option A: PayFast Instant Hard-Lock */}
            <div className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#231b1c]">
                <CreditCard className="h-4 w-4 text-[#9e4f5e]" />
                PayFast (Instant Hard-Lock)
              </div>
              <p className="mt-1 text-xs text-[#6c5b5e]">
                Card, Instant EFT, Apple Pay &amp; SnapScan. Auto-confirms immediately on payment!
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMode("DEPOSIT")}
                  className={`rounded-xl border p-2.5 text-xs font-semibold ${
                    payMode === "DEPOSIT"
                      ? "border-[#9e4f5e] bg-[#fdf5f6] text-[#9e4f5e]"
                      : "border-[#eadfe1] text-[#6c5b5e]"
                  }`}
                >
                  Deposit {formatZar(booking.depositRequiredCents)}
                </button>
                <button
                  type="button"
                  onClick={() => setPayMode("FULL")}
                  className={`rounded-xl border p-2.5 text-xs font-semibold ${
                    payMode === "FULL"
                      ? "border-[#9e4f5e] bg-[#fdf5f6] text-[#9e4f5e]"
                      : "border-[#eadfe1] text-[#6c5b5e]"
                  }`}
                >
                  Full {formatZar(booking.balanceDueCents)}
                </button>
              </div>

              <button
                type="button"
                disabled={busyPayFast}
                onClick={handlePayFastCheckout}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#9e4f5e] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#843e4c] disabled:opacity-50"
              >
                {busyPayFast && <Loader2 className="h-4 w-4 animate-spin" />}
                Pay{" "}
                {formatZar(
                  payMode === "FULL" ? booking.balanceDueCents : booking.depositRequiredCents
                )}{" "}
                with PayFast
              </button>
            </div>

            {/* Option B: Bank Transfer (EFT) + PoP Upload */}
            <div className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#231b1c]">
                <Landmark className="h-4 w-4 text-[#9e4f5e]" />
                Bank Transfer (EFT + Proof)
              </div>
              <dl className="mt-3 space-y-1 rounded-xl bg-[#faf7f5] p-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#6c5b5e]">Bank:</dt>
                  <dd className="font-semibold">{settings.eftBankName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6c5b5e]">Holder:</dt>
                  <dd className="font-semibold">{settings.eftAccountHolder}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6c5b5e]">Account:</dt>
                  <dd className="font-mono font-semibold">{settings.eftAccountNumber}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6c5b5e]">Branch:</dt>
                  <dd className="font-mono font-semibold">{settings.eftBranchCode}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6c5b5e]">Reference:</dt>
                  <dd className="font-mono font-bold text-[#9e4f5e]">{booking.referenceCode}</dd>
                </div>
              </dl>

              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#cfa8b0] bg-[#fdf9fa] px-4 py-2.5 text-xs font-semibold text-[#9e4f5e] hover:bg-[#f5e6e8]">
                {uploadingPop ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span>{uploadingPop ? "Uploading PoP..." : "Upload Proof of Payment"}</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={handlePopUpload}
                />
              </label>

              <a
                href={waPopLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#eadfe1] py-2 text-xs font-medium text-[#231b1c] hover:bg-[#faf7f5]"
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                Or send PoP screenshot on WhatsApp
              </a>
            </div>
          </div>
        )}

        <div className="text-center">
          <Link href="/" className="text-xs font-medium text-[#6c5b5e] hover:text-[#9e4f5e]">
            ← Back to {settings.salonName}
          </Link>
        </div>
      </div>
    </div>
  );
}
