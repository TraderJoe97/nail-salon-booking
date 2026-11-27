"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircle,
  Sparkles,
  UserX,
  X,
  Bot,
} from "lucide-react";
import { formatZar } from "@/lib/pricing";

interface AdminBooking {
  id: string;
  referenceCode: string;
  manageToken: string;
  status: string;
  source: string;
  startAt: string;
  softLockExpiresAt: string | null;
  service: { name: string };
  addons: Array<{ id: string; name: string }>;
  client: {
    name: string;
    phoneE164: string;
    noShowCount: number;
    completedVisits: number;
    nailNotes: string | null;
  };
  totalCents: number;
  depositRequiredCents: number;
  amountPaidCents: number;
  balanceDueCents: number;
  refundDueCents: number;
  popImageUrl: string | null;
  paymentMethod: string | null;
  waReminderLink: string;
}

interface DashboardPayload {
  mode: "DATABASE" | "DEMO";
  adminEmail?: string;
  authDemoMode?: boolean;
  settings: { salonName: string };
  stats: {
    pendingCount: number;
    upcomingConfirmedCount: number;
    totalCollectedFormatted: string;
    totalBalanceDueFormatted: string;
    totalRefundDueFormatted: string;
    noShowCount: number;
  };
  pendingApprovals: AdminBooking[];
  upcomingConfirmed: AdminBooking[];
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"pending" | "agenda">("pending");
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const res = await fetch("/api/admin/dashboard");
    if (res.status === 401) {
      window.location.href = "/admin/login";
      return;
    }
    if (!res.ok) {
      setError("Failed to load dashboard.");
      setLoading(false);
      return;
    }
    const json = (await res.json()) as DashboardPayload;
    setData(json);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function runBookingAction(
    id: string,
    action: "APPROVE" | "DECLINE" | "CANCEL" | "NO_SHOW"
  ) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(id)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setBusyId(null);
    }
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
      <div className="p-8 text-center text-sm text-red-700">{error ?? "Unavailable"}</div>
    );
  }

  return (
    <div className="min-h-screen pb-16">
      {/* Mobile-First PWA Header */}
      <header className="sticky top-0 z-20 border-b border-[#eadfe1] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#9e4f5e] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#231b1c]">{data.settings.salonName}</p>
              <p className="text-[11px] text-[#6c5b5e]">
                {data.mode === "DEMO" ? "Interactive Demo Mode" : "Live Neon Postgres"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/book"
              className="rounded-full border border-[#eadfe1] px-3 py-1.5 text-xs font-semibold text-[#231b1c] hover:bg-[#faf7f5]"
            >
              Public Site
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-5">
        {/* KPI Revenue & Queue Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#eadfe1] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#6c5b5e]">Pending Approvals</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{data.stats.pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-[#eadfe1] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#6c5b5e]">Upcoming Confirmed</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {data.stats.upcomingConfirmedCount}
            </p>
          </div>
          <div className="rounded-2xl border border-[#eadfe1] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#6c5b5e]">Collected (ZAR)</p>
            <p className="mt-1 text-2xl font-bold text-[#231b1c]">
              {data.stats.totalCollectedFormatted}
            </p>
          </div>
          <div className="rounded-2xl border border-[#eadfe1] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#6c5b5e]">Balance Due at Salon</p>
            <p className="mt-1 text-2xl font-bold text-[#9e4f5e]">
              {data.stats.totalBalanceDueFormatted}
            </p>
          </div>
        </section>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-[#eadfe1] pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === "pending"
                ? "bg-[#9e4f5e] text-white"
                : "bg-white text-[#6c5b5e] hover:bg-[#f5e6e8]"
            }`}
          >
            Pending EFT / Soft-Locks ({data.pendingApprovals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("agenda")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === "agenda"
                ? "bg-[#9e4f5e] text-white"
                : "bg-white text-[#6c5b5e] hover:bg-[#f5e6e8]"
            }`}
          >
            Confirmed Agenda ({data.upcomingConfirmed.length})
          </button>
        </div>

        {/* Pending Queue + PoP Viewer + 1-Tap Approve/Decline */}
        {activeTab === "pending" && (
          <section className="space-y-4">
            {data.pendingApprovals.length === 0 ? (
              <div className="rounded-2xl border border-[#eadfe1] bg-white p-8 text-center text-sm text-[#6c5b5e]">
                All caught up! No pending soft-locks or EFT proofs waiting right now.
              </div>
            ) : (
              data.pendingApprovals.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          {b.status.replace("_", " ")}
                        </span>
                        <span className="text-xs font-mono text-[#6c5b5e]">
                          {b.referenceCode}
                        </span>
                        <span className="text-[11px] text-[#6c5b5e]">via {b.source}</span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-[#231b1c]">
                        {b.client.name} · {b.service.name}
                      </h3>
                      <p className="text-xs text-[#6c5b5e]">
                        {new Date(b.startAt).toLocaleString("en-ZA", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · Deposit required: <strong>{formatZar(b.depositRequiredCents)}</strong>{" "}
                        (Total {formatZar(b.totalCents)})
                      </p>
                      {b.softLockExpiresAt && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700">
                          <Clock className="h-3 w-3" />
                          Soft-lock expires{" "}
                          {new Date(b.softLockExpiresAt).toLocaleTimeString("en-ZA", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      )}
                      {b.client.nailNotes && (
                        <p className="mt-2 rounded-lg bg-[#faf7f5] px-3 py-1.5 text-xs text-[#6c5b5e]">
                          💅 <strong>Client notes:</strong> {b.client.nailNotes}
                        </p>
                      )}
                    </div>

                    {b.popImageUrl && (
                      <a
                        href={b.popImageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#eadfe1]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={b.popImageUrl}
                          alt="Proof of Payment"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/60 py-0.5 text-[10px] font-semibold text-white">
                          PoP <ExternalLink className="h-2.5 w-2.5" />
                        </span>
                      </a>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#eadfe1] pt-3">
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => runBookingAction(b.id, "APPROVE")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve &amp; Hard-Lock
                    </button>
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => runBookingAction(b.id, "DECLINE")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline &amp; Release Slot
                    </button>
                    <a
                      href={b.waReminderLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#eadfe1] px-3.5 py-2 text-xs font-semibold text-[#231b1c] hover:bg-[#faf7f5]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                      1-Tap WhatsApp
                    </a>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {/* Confirmed Agenda */}
        {activeTab === "agenda" && (
          <section className="space-y-4">
            {data.upcomingConfirmed.length === 0 ? (
              <div className="rounded-2xl border border-[#eadfe1] bg-white p-8 text-center text-sm text-[#6c5b5e]">
                No upcoming confirmed bookings yet.
              </div>
            ) : (
              data.upcomingConfirmed.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[#eadfe1] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        CONFIRMED · {b.paymentMethod ?? "PAID"}
                      </span>
                      <h3 className="mt-2 text-base font-bold text-[#231b1c]">
                        {b.client.name} · {b.service.name}
                      </h3>
                      <p className="text-xs text-[#6c5b5e]">
                        {new Date(b.startAt).toLocaleString("en-ZA", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · Paid {formatZar(b.amountPaidCents)} · Balance due:{" "}
                        <strong>{formatZar(b.balanceDueCents)}</strong>
                      </p>
                      {b.client.nailNotes && (
                        <p className="mt-2 rounded-lg bg-[#faf7f5] px-3 py-1.5 text-xs text-[#6c5b5e]">
                          💅 {b.client.nailNotes} (Visits: {b.client.completedVisits} · No-shows:{" "}
                          {b.client.noShowCount})
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#eadfe1] pt-3">
                    <a
                      href={b.waReminderLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#9e4f5e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#843e4c]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send Free 24h Reminder (wa.me)
                    </a>
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => runBookingAction(b.id, "NO_SHOW")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      Mark No-Show
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {/* Dual-Scope MCP Server Info Card */}
        <section className="rounded-2xl border border-[#eadfe1] bg-[#231b1c] p-5 text-white">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Bot className="h-4 w-4 text-[#f5b7c2]" />
            WhatsApp Business Coexistence &amp; Dual-Scope MCP Ready
          </div>
          <p className="mt-1.5 text-xs text-white/75">
            Streamable HTTP MCP endpoint: <code className="text-[#f5b7c2]">/api/mcp</code> ·
            WhatsApp Webhook: <code className="text-[#f5b7c2]">/api/webhooks/whatsapp</code> ·
            PayFast ITN: <code className="text-[#f5b7c2]">/api/webhooks/payfast</code>
          </p>
        </section>
      </main>
    </div>
  );
}
