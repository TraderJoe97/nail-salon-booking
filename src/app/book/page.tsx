"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Loader2,
  Sparkles,
  Tag,
} from "lucide-react";
import { formatZar } from "@/lib/pricing";

interface ServiceItem {
  id: string;
  name: string;
  category: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
}

interface AddonItem {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
}

interface SlotItem {
  startIso: string;
  endIso: string;
  label: string;
}

interface SalonSettings {
  salonName: string;
  softLockHours: number;
  cleanupBufferMinutes: number;
  depositType: "PERCENT" | "FLAT";
  depositValue: number;
  nonRefundableAmountCents: number;
}

function getNextDays(count: number): Array<{ ymd: string; label: string; dayName: string }> {
  const days: Array<{ ymd: string; label: string; dayName: string }> = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
    const ymd = d.toISOString().slice(0, 10);
    days.push({
      ymd,
      dayName: d.toLocaleDateString("en-ZA", { weekday: "short" }),
      label: d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" }),
    });
  }
  return days;
}

function BookPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [addons, setAddons] = useState<AddonItem[]>([]);
  const [settings, setSettings] = useState<SalonSettings | null>(null);

  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  const days = useMemo(() => getNextDays(14), []);
  const [selectedDate, setSelectedDate] = useState<string>(days[1]?.ymd ?? days[0].ymd);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlotIso, setSelectedSlotIso] = useState<string>("");

  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [clientNotes, setClientNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/catalog")
      .then((r) => r.json())
      .then((data) => {
        setServices(data.services ?? []);
        setAddons(data.addons ?? []);
        setSettings(data.settings ?? null);

        const qsService = searchParams.get("serviceId");
        const qsAddons = (searchParams.get("addons") ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        if (qsService && (data.services ?? []).some((s: ServiceItem) => s.id === qsService)) {
          setSelectedServiceId(qsService);
        } else if (data.services?.[0]?.id) {
          setSelectedServiceId(data.services[0].id);
        }
        if (qsAddons.length > 0) {
          setSelectedAddonIds(qsAddons);
        }
      })
      .finally(() => setLoadingCatalog(false));
  }, [searchParams]);

  useEffect(() => {
    if (!selectedServiceId || !selectedDate) return;
    setLoadingSlots(true);
    setSelectedSlotIso("");
    const qs = new URLSearchParams({
      date: selectedDate,
      serviceId: selectedServiceId,
      addonIds: selectedAddonIds.join(","),
    });
    fetch(`/api/availability?${qs.toString()}`)
      .then((r) => r.json())
      .then((data) => setSlots(data.slots ?? []))
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [selectedServiceId, selectedAddonIds, selectedDate]);

  const selectedService = services.find((s) => s.id === selectedServiceId);
  const selectedAddons = addons.filter((a) => selectedAddonIds.includes(a.id));

  const totalDuration =
    (selectedService?.durationMinutes ?? 0) +
    selectedAddons.reduce((sum, a) => sum + a.durationMinutes, 0);
  const totalPriceCents =
    (selectedService?.priceCents ?? 0) +
    selectedAddons.reduce((sum, a) => sum + a.priceCents, 0);
  const estimatedDepositCents = settings
    ? settings.depositType === "PERCENT"
      ? Math.round((totalPriceCents * settings.depositValue) / 100)
      : Math.min(totalPriceCents, settings.depositValue)
    : Math.round(totalPriceCents * 0.5);

  function toggleAddon(id: string) {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedServiceId || !selectedSlotIso) {
      setError("Please choose a service and an available time slot.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: selectedServiceId,
          addonIds: selectedAddonIds,
          startIso: selectedSlotIso,
          clientName,
          clientPhone,
          clientEmail,
          promoCode: promoCode.trim() || undefined,
          clientNotes: clientNotes.trim() || undefined,
          source: "WEB",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not create booking.");
        setSubmitting(false);
        return;
      }
      router.push(`/manage/${json.booking.manageToken}`);
    } catch {
      setError("Network error while creating your booking.");
      setSubmitting(false);
    }
  }

  if (loadingCatalog) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#9e4f5e]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-20 border-b border-[#eadfe1] bg-[#faf7f5]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6c5b5e] hover:text-[#231b1c]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
          <span className="font-serif-editorial text-lg font-semibold text-[#231b1c]">
            {settings?.salonName ?? "Book Appointment"}
          </span>
          <span className="text-xs font-medium text-[#9e4f5e]">
            {settings?.softLockHours ?? 5}h Soft-Lock
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-6">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Step 1: Base Service */}
          <section className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#231b1c]">
              <Sparkles className="h-4 w-4 text-[#9e4f5e]" />
              1. Choose your base service
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {services.map((svc) => {
                const active = svc.id === selectedServiceId;
                return (
                  <button
                    type="button"
                    key={svc.id}
                    onClick={() => setSelectedServiceId(svc.id)}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? "border-[#9e4f5e] bg-[#fdf5f6] ring-1 ring-[#9e4f5e]"
                        : "border-[#eadfe1] hover:border-[#cfa8b0]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#231b1c]">{svc.name}</p>
                        <p className="mt-0.5 text-xs text-[#6c5b5e]">{svc.durationMinutes} min</p>
                      </div>
                      <span className="text-sm font-bold text-[#9e4f5e]">
                        {formatZar(svc.priceCents)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Stackable Add-ons */}
            <div className="mt-6 border-t border-[#eadfe1] pt-5">
              <p className="text-sm font-semibold text-[#231b1c]">
                Optional add-ons (duration &amp; price stack automatically)
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {addons.map((addon) => {
                  const active = selectedAddonIds.includes(addon.id);
                  return (
                    <button
                      type="button"
                      key={addon.id}
                      onClick={() => toggleAddon(addon.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? "border-[#9e4f5e] bg-[#9e4f5e] text-white"
                          : "border-[#eadfe1] bg-[#faf7f5] text-[#231b1c] hover:border-[#9e4f5e]"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span>{addon.name}</span>
                      <span className={active ? "text-white/85" : "text-[#6c5b5e]"}>
                        +{formatZar(addon.priceCents)} · {addon.durationMinutes}m
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Step 2: Date & Available Time Slots */}
          <section className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#231b1c]">
              <Calendar className="h-4 w-4 text-[#9e4f5e]" />
              2. Pick a date &amp; time ({totalDuration} min session)
            </h2>

            <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
              {days.map((d) => {
                const active = d.ymd === selectedDate;
                return (
                  <button
                    type="button"
                    key={d.ymd}
                    onClick={() => setSelectedDate(d.ymd)}
                    className={`flex min-w-[72px] flex-col items-center rounded-xl border px-3 py-2.5 text-xs transition ${
                      active
                        ? "border-[#9e4f5e] bg-[#9e4f5e] text-white"
                        : "border-[#eadfe1] bg-[#faf7f5] text-[#231b1c] hover:border-[#9e4f5e]"
                    }`}
                  >
                    <span className="opacity-80">{d.dayName}</span>
                    <span className="mt-0.5 font-semibold">{d.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              {loadingSlots ? (
                <div className="flex items-center gap-2 py-4 text-xs text-[#6c5b5e]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#9e4f5e]" />
                  Checking real-time availability...
                </div>
              ) : slots.length === 0 ? (
                <p className="rounded-xl bg-[#faf7f5] p-4 text-xs text-[#6c5b5e]">
                  No open slots available on this date (studio may be closed or fully booked). Try another day!
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {slots.map((slot) => {
                    const active = slot.startIso === selectedSlotIso;
                    return (
                      <button
                        type="button"
                        key={slot.startIso}
                        onClick={() => setSelectedSlotIso(slot.startIso)}
                        className={`rounded-xl border py-2.5 text-sm font-semibold transition ${
                          active
                            ? "border-[#9e4f5e] bg-[#9e4f5e] text-white"
                            : "border-[#eadfe1] bg-white text-[#231b1c] hover:border-[#9e4f5e]"
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Step 3: Frictionless Guest Details */}
          <section className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-[#231b1c]">
              3. Your details (no account needed)
            </h2>
            <p className="mt-1 text-xs text-[#6c5b5e]">
              Matched to your WhatsApp number so web &amp; WhatsApp bookings stay synced and earn loyalty rewards.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#231b1c]">Full Name *</label>
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Lerato Khumalo"
                  className="mt-1 w-full rounded-xl border border-[#eadfe1] px-3.5 py-2.5 text-sm outline-none focus:border-[#9e4f5e]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231b1c]">
                  WhatsApp Number (SA) *
                </label>
                <input
                  required
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="e.g. 082 555 1234"
                  className="mt-1 w-full rounded-xl border border-[#eadfe1] px-3.5 py-2.5 text-sm outline-none focus:border-[#9e4f5e]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231b1c]">
                  Email (optional — for calendar invite)
                </label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="lerato@example.com"
                  className="mt-1 w-full rounded-xl border border-[#eadfe1] px-3.5 py-2.5 text-sm outline-none focus:border-[#9e4f5e]"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-[#231b1c]">
                  <Tag className="h-3.5 w-3.5 text-[#9e4f5e]" />
                  Promo Code (optional — try GLOW10)
                </label>
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="GLOW10"
                  className="mt-1 w-full rounded-xl border border-[#eadfe1] px-3.5 py-2.5 text-sm uppercase outline-none focus:border-[#9e4f5e]"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-[#231b1c]">
                Nail shape / length or inspo notes (optional)
              </label>
              <textarea
                rows={2}
                value={clientNotes}
                onChange={(e) => setClientNotes(e.target.value)}
                placeholder="e.g. Short almond, sheer milky pink..."
                className="mt-1 w-full rounded-xl border border-[#eadfe1] px-3.5 py-2.5 text-sm outline-none focus:border-[#9e4f5e]"
              />
            </div>
          </section>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Summary & Soft-Lock Submit Bar */}
          <div className="rounded-2xl border border-[#eadfe1] bg-[#231b1c] p-5 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-white/70">
                  {selectedService?.name}
                  {selectedAddons.length > 0 ? ` + ${selectedAddons.length} add-on(s)` : ""} ·{" "}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {totalDuration} min
                  </span>
                </p>
                <p className="mt-1 text-xl font-bold">
                  Total {formatZar(totalPriceCents)}{" "}
                  <span className="text-sm font-normal text-[#f5b7c2]">
                    (Deposit {formatZar(estimatedDepositCents)} to hard-lock)
                  </span>
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedSlotIso}
                className="inline-flex items-center gap-2 rounded-full bg-[#9e4f5e] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#b76071] disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Reserve Slot ({settings?.softLockHours ?? 5}h Hold)
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#9e4f5e]" />
        </div>
      }
    >
      <BookPageInner />
    </Suspense>
  );
}
