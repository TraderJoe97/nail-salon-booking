import Link from "next/link";
import { Calendar, Clock, MessageCircle, ShieldCheck, Sparkles, ArrowRight } from "lucide-react";
import { getSalonCatalog } from "@/lib/booking-service";
import { formatZar } from "@/lib/pricing";
import { buildWaMeLink } from "@/lib/phone";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const catalog = await getSalonCatalog();
  const { settings, services, lookbook } = catalog;
  const waBookLink = buildWaMeLink(
    settings.whatsappPhoneE164,
    `Hi ${settings.salonName}! I'd love to book a nail appointment 💅`
  );

  return (
    <div className="min-h-screen">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#eadfe1] bg-[#faf7f5]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#9e4f5e] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="font-serif-editorial text-xl font-semibold tracking-tight text-[#231b1c]">
              {settings.salonName}
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="rounded-full px-3 py-1.5 text-xs font-medium text-[#6c5b5e] transition hover:bg-[#f5e6e8] hover:text-[#231b1c]"
            >
              Admin PWA
            </Link>
            <Link
              href="/book"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#9e4f5e] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#843e4c]"
            >
              Book Now
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pt-16">
        <div className="rounded-3xl border border-[#eadfe1] bg-gradient-to-br from-white via-[#fdf9fa] to-[#f7eaec] p-8 shadow-sm sm:p-12">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#f5e6e8] px-3.5 py-1 text-xs font-semibold text-[#9e4f5e]">
              <span>{settings.address}</span>
              <span>•</span>
              <span>ZAR • Instant PayFast &amp; EFT</span>
            </div>
            <h1 className="font-serif-editorial text-4xl font-semibold leading-tight text-[#231b1c] sm:text-5xl">
              Healthy natural nails, sculpted artistry &amp; effortless booking.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#6c5b5e] sm:text-lg">
              {settings.tagline}. Reserve online in 60 seconds or chat with our WhatsApp booking
              concierge — every slot is soft-locked for {settings.softLockHours} hours while you
              complete your deposit.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/book"
                className="inline-flex items-center gap-2 rounded-full bg-[#9e4f5e] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#843e4c]"
              >
                <Calendar className="h-4 w-4" />
                Book Online
              </Link>
              <a
                href={waBookLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-[#d6c3c7] bg-white px-6 py-3 text-sm font-semibold text-[#231b1c] transition hover:border-[#9e4f5e] hover:bg-[#faf7f5]"
              >
                <MessageCircle className="h-4 w-4 text-emerald-600" />
                Book via WhatsApp
              </a>
            </div>
          </div>

          {/* Transparent Booking Policy Strip */}
          <div className="mt-9 grid gap-4 border-t border-[#eadfe1] pt-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#9e4f5e]" />
              <div>
                <p className="text-sm font-semibold text-[#231b1c]">
                  {settings.softLockHours}-Hour Soft-Lock Hold
                </p>
                <p className="text-xs text-[#6c5b5e]">
                  Your slot stays reserved while you pay via PayFast or upload EFT Proof of Payment.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#9e4f5e]" />
              <div>
                <p className="text-sm font-semibold text-[#231b1c]">
                  Flexible Deposit or Full Pay
                </p>
                <p className="text-xs text-[#6c5b5e]">
                  Pay {settings.depositType === "PERCENT" ? `${settings.depositValue}%` : formatZar(settings.depositValue)} deposit or full amount upfront ({formatZar(settings.nonRefundableAmountCents)} non-refundable no-show fee).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#9e4f5e]" />
              <div>
                <p className="text-sm font-semibold text-[#231b1c]">
                  Loyalty Rewards Built In
                </p>
                <p className="text-xs text-[#6c5b5e]">
                  Enjoy {settings.loyaltyDiscountPercent}% off every {settings.loyaltyVisitsRequired}th visit automatically matched by your WhatsApp number.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Public Lookbook ("Book this look") */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9e4f5e]">
              Studio Lookbook
            </p>
            <h2 className="font-serif-editorial mt-1 text-3xl font-semibold text-[#231b1c]">
              Tap a set to book the exact look
            </h2>
          </div>
          <Link
            href="/book"
            className="text-sm font-semibold text-[#9e4f5e] hover:underline"
          >
            Custom menu →
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {lookbook.map((item) => {
            const bookHref = `/book?serviceId=${encodeURIComponent(item.baseServiceId ?? "")}&addons=${encodeURIComponent(item.addonIds.join(","))}`;
            return (
              <div
                key={item.id}
                className="group overflow-hidden rounded-2xl border border-[#eadfe1] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#f5e6e8]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute bottom-2.5 left-2.5 flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-[#231b1c] backdrop-blur-sm"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="font-semibold text-[#231b1c]">{item.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-[#6c5b5e]">{item.caption}</p>
                  <Link
                    href={bookHref}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#f5e6e8] px-3 py-2 text-xs font-semibold text-[#9e4f5e] transition hover:bg-[#9e4f5e] hover:text-white"
                  >
                    Book This Look
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Services Menu Preview */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9e4f5e]">
            Treatment Menu
          </p>
          <h2 className="font-serif-editorial mt-1 text-3xl font-semibold text-[#231b1c]">
            Signature Nail Services
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {services.map((svc) => (
            <Link
              key={svc.id}
              href={`/book?serviceId=${encodeURIComponent(svc.id)}`}
              className="flex items-center justify-between gap-4 rounded-2xl border border-[#eadfe1] bg-white p-5 transition hover:border-[#9e4f5e] hover:shadow-sm"
            >
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9e4f5e]">
                  {svc.category}
                </span>
                <h3 className="mt-0.5 text-base font-semibold text-[#231b1c]">{svc.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6c5b5e]">{svc.description}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-base font-bold text-[#231b1c]">{formatZar(svc.priceCents)}</p>
                <p className="text-xs text-[#6c5b5e]">{svc.durationMinutes} min</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
