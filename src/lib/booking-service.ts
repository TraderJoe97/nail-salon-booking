import crypto from "node:crypto";
import { addHours, addMinutes, subHours } from "date-fns";
import { eq, and, gte, lte, desc, asc, inArray } from "drizzle-orm";
import {
  getDb,
  isDatabaseConfigured,
  salonSettings,
  staff,
  workingHours,
  blockedSlots,
  services,
  serviceAddons,
  lookbookItems,
  clients,
  promoCodes,
  bookings,
  bookingAddons,
  paymentTransactions,
  whatsappThreads,
} from "@/db";
import {
  computeAvailableSlots,
  getDayOfWeekInTimezone,
  isBookingActivelyBlocking,
  type TimeSlot,
} from "./availability";
import {
  calculateBookingPrice,
  calculateCancellationLedger,
  formatZar,
  type PriceBreakdown,
} from "./pricing";
import { normalizePhoneToE164, buildWaMeLink, isWithinFree24hWindow } from "./phone";

export interface CatalogService {
  id: string;
  name: string;
  category: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
  imageUrl: string | null;
}

export interface CatalogAddon {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
}

export interface CatalogLookbookItem {
  id: string;
  title: string;
  caption: string;
  imageUrl: string;
  tags: string[];
  baseServiceId: string | null;
  addonIds: string[];
}

export interface SalonSettingsDTO {
  salonName: string;
  tagline: string;
  timezone: string;
  currency: string;
  address: string;
  whatsappPhoneE164: string;
  instagramHandle: string | null;
  softLockHours: number;
  cleanupBufferMinutes: number;
  slotIntervalMinutes: number;
  minLeadTimeMinutes: number;
  rescheduleCutoffHours: number;
  maxSelfReschedules: number;
  depositType: "PERCENT" | "FLAT";
  depositValue: number;
  nonRefundableAmountCents: number;
  eftBankName: string;
  eftAccountHolder: string;
  eftAccountNumber: string;
  eftBranchCode: string;
  eftReferencePrefix: string;
  loyaltyVisitsRequired: number;
  loyaltyDiscountPercent: number;
  whatsappCoexistencePauseMinutes: number;
}

export interface BookingDetailDTO {
  id: string;
  referenceCode: string;
  manageToken: string;
  status: string;
  source: string;
  startAt: string;
  endAt: string;
  bufferEndAt: string;
  softLockExpiresAt: string | null;
  isExpiredSoftLock: boolean;
  service: { id: string; name: string; durationMinutes: number; priceCents: number };
  addons: Array<{ id: string; name: string; durationMinutes: number; priceCents: number }>;
  client: {
    id: string;
    name: string;
    phoneE164: string;
    email: string | null;
    noShowCount: number;
    completedVisits: number;
    nailNotes: string | null;
  };
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  depositRequiredCents: number;
  nonRefundableCents: number;
  amountPaidCents: number;
  balanceDueCents: number;
  refundDueCents: number;
  rescheduleCount: number;
  clientNotes: string | null;
  popImageUrl: string | null;
  paymentMethod: string | null;
  waReminderLink: string;
}

// ============================================================================
// In-Memory Demo Store (used automatically when DATABASE_URL is not configured)
// ============================================================================

const DEMO_STAFF_ID = "00000000-0000-4000-8000-000000000001";

const demoSettings: SalonSettingsDTO = {
  salonName: "Velvet & Gloss Nail Studio",
  tagline: "Bespoke BIAB, gel overlays & sculpted nail artistry in Joburg",
  timezone: "Africa/Johannesburg",
  currency: "ZAR",
  address: "Sandton, Johannesburg",
  whatsappPhoneE164: "+27820000000",
  instagramHandle: "@velvetandgloss.nails",
  softLockHours: 5,
  cleanupBufferMinutes: 15,
  slotIntervalMinutes: 30,
  minLeadTimeMinutes: 60,
  rescheduleCutoffHours: 24,
  maxSelfReschedules: 1,
  depositType: "PERCENT",
  depositValue: 50,
  nonRefundableAmountCents: 10000,
  eftBankName: "FNB / First National Bank",
  eftAccountHolder: "Velvet & Gloss Studio",
  eftAccountNumber: "62000000000",
  eftBranchCode: "250655",
  eftReferencePrefix: "NAILS-",
  loyaltyVisitsRequired: 5,
  loyaltyDiscountPercent: 15,
  whatsappCoexistencePauseMinutes: 120,
};

const demoServices: CatalogService[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "Rubber Base / BIAB Overlay",
    category: "Gel & BIAB",
    description:
      "Strengthening builder-in-a-bottle overlay on natural nails with precision cuticle prep and high-gloss color.",
    durationMinutes: 60,
    priceCents: 38000,
    imageUrl: null,
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "Classic Gel Manicure",
    category: "Gel & BIAB",
    description:
      "Precision nail shaping, gentle cuticle care, long-wear gel polish, and nourishing cuticle oil finish.",
    durationMinutes: 45,
    priceCents: 28000,
    imageUrl: null,
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    name: "Soft Gel Extensions (Gel-X)",
    category: "Extensions",
    description:
      "Lightweight soak-off full-cover soft gel extensions customized to your preferred length and shape.",
    durationMinutes: 90,
    priceCents: 48000,
    imageUrl: null,
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    name: "Sculpted Acrylic Full Set",
    category: "Extensions",
    description:
      "Durable custom-sculpted acrylic extensions finished with your choice of single gel color.",
    durationMinutes: 105,
    priceCents: 52000,
    imageUrl: null,
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    name: "BIAB / Acrylic Fill & Rebalance",
    category: "Maintenance",
    description: "3–4 week infill, structure rebalance, cuticle refresh, and new gel color.",
    durationMinutes: 75,
    priceCents: 36000,
    imageUrl: null,
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    name: "Luxury Gel Pedicure",
    category: "Pedicure",
    description: "Warm botanical soak, exfoliation, heel smoothing, cuticle care, and chip-free gel.",
    durationMinutes: 60,
    priceCents: 35000,
    imageUrl: null,
  },
];

const demoAddons: CatalogAddon[] = [
  {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Existing Gel / BIAB Soak-Off",
    description: "Damage-free removal before your fresh set.",
    durationMinutes: 15,
    priceCents: 8000,
  },
  {
    id: "20000000-0000-4000-8000-000000000002",
    name: "Classic / Micro French Tips",
    description: "Hand-painted crisp white, pastel, or metallic French tips.",
    durationMinutes: 20,
    priceCents: 9000,
  },
  {
    id: "20000000-0000-4000-8000-000000000003",
    name: "Glazed Donut / Pearl Chrome",
    description: "Mirror-finish pearl or aurora chrome glaze over your shade.",
    durationMinutes: 15,
    priceCents: 7500,
  },
  {
    id: "20000000-0000-4000-8000-000000000004",
    name: "Nail Art — Tier 1 (Minimal)",
    description: "Minimalist lines, hearts, dots, or accent foils on 2–4 nails.",
    durationMinutes: 15,
    priceCents: 8000,
  },
  {
    id: "20000000-0000-4000-8000-000000000005",
    name: "Nail Art — Tier 2 (Bespoke / 3D)",
    description: "Hand-painted art, blooming gel, aura nails, or 3D charms.",
    durationMinutes: 30,
    priceCents: 16000,
  },
];

const demoLookbook: CatalogLookbookItem[] = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    title: "Milky Glazed Almond",
    caption: "Soft milky BIAB overlay finished with pearl glazed-donut chrome.",
    imageUrl: "https://images.unsplash.com/photo-1604654894610-df63bc536371?w=800&q=80",
    tags: ["BIAB", "Chrome", "Clean Girl"],
    baseServiceId: demoServices[0].id,
    addonIds: [demoAddons[2].id],
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    title: "Rosewater Micro French",
    caption: "Sheer blush Gel-X extensions with ultra-fine white micro-French tips.",
    imageUrl: "https://images.unsplash.com/photo-1632345031435-8727f6897d53?w=800&q=80",
    tags: ["Gel-X", "French", "Bridal"],
    baseServiceId: demoServices[2].id,
    addonIds: [demoAddons[1].id],
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    title: "Espresso Aura & Gold Foil",
    caption: "Sculpted medium coffin set with warm espresso aura and gold leaf.",
    imageUrl: "https://images.unsplash.com/photo-1519014816548-bf5fe059798b?w=800&q=80",
    tags: ["Acrylic", "Aura", "Nail Art"],
    baseServiceId: demoServices[3].id,
    addonIds: [demoAddons[4].id],
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    title: "Cherry Gloss Short Square",
    caption: "High-shine deep cherry classic gel manicure with minimalist accent art.",
    imageUrl: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800&q=80",
    tags: ["Gel", "Short", "Classic"],
    baseServiceId: demoServices[1].id,
    addonIds: [demoAddons[3].id],
  },
];

const demoWorkingHours = [
  { dayOfWeek: 0, isOpen: false, startTime: "09:00", endTime: "14:00", breakStart: null, breakEnd: null },
  { dayOfWeek: 1, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
  { dayOfWeek: 2, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
  { dayOfWeek: 3, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
  { dayOfWeek: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breakStart: "13:00", breakEnd: "13:30" },
  { dayOfWeek: 5, isOpen: true, startTime: "09:00", endTime: "18:00", breakStart: "13:00", breakEnd: "13:30" },
  { dayOfWeek: 6, isOpen: true, startTime: "08:30", endTime: "15:30", breakStart: null, breakEnd: null },
];

const globalForDemo = globalThis as unknown as {
  __demoBookings?: BookingDetailDTO[];
  __demoThreads?: Map<
    string,
    { lastClientMessageAt?: Date; botPausedUntil?: Date; pendingBookingId?: string }
  >;
};

function getDemoBookings(): BookingDetailDTO[] {
  if (!globalForDemo.__demoBookings) {
    const tomorrow = addHours(new Date(), 26);
    tomorrow.setMinutes(0, 0, 0);
    const softExpiry = addHours(new Date(), 4);

    globalForDemo.__demoBookings = [
      {
        id: "90000000-0000-4000-8000-000000000001",
        referenceCode: "NAILS-4K8P2",
        manageToken: "demo-pending-eft-token",
        status: "PENDING_APPROVAL",
        source: "WHATSAPP",
        startAt: tomorrow.toISOString(),
        endAt: addMinutes(tomorrow, 75).toISOString(),
        bufferEndAt: addMinutes(tomorrow, 90).toISOString(),
        softLockExpiresAt: softExpiry.toISOString(),
        isExpiredSoftLock: false,
        service: demoServices[0],
        addons: [demoAddons[2]],
        client: {
          id: "80000000-0000-4000-8000-000000000001",
          name: "Thandi Mokoena",
          phoneE164: "+27825551234",
          email: "thandi@example.com",
          noShowCount: 0,
          completedVisits: 4,
          nailNotes: "Prefers short almond shape, sensitive cuticles, loves milky neutral shades.",
        },
        subtotalCents: 45500,
        discountCents: 6825,
        totalCents: 38675,
        depositRequiredCents: 19338,
        nonRefundableCents: 10000,
        amountPaidCents: 0,
        balanceDueCents: 38675,
        refundDueCents: 0,
        rescheduleCount: 0,
        clientNotes: "Uploaded FNB EFT proof via WhatsApp — excited for visit #5!",
        popImageUrl: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=600&q=80",
        paymentMethod: "EFT",
        waReminderLink: buildWaMeLink(
          "+27825551234",
          "Hi Thandi! Quick reminder about your nail appointment at Velvet & Gloss Nail Studio (Ref: NAILS-4K8P2). See you soon!"
        ),
      },
      {
        id: "90000000-0000-4000-8000-000000000002",
        referenceCode: "NAILS-7M2Q9",
        manageToken: "demo-confirmed-payfast-token",
        status: "CONFIRMED",
        source: "WEB",
        startAt: addMinutes(tomorrow, 120).toISOString(),
        endAt: addMinutes(tomorrow, 230).toISOString(),
        bufferEndAt: addMinutes(tomorrow, 245).toISOString(),
        softLockExpiresAt: null,
        isExpiredSoftLock: false,
        service: demoServices[2],
        addons: [demoAddons[1]],
        client: {
          id: "80000000-0000-4000-8000-000000000002",
          name: "Chloe van der Merwe",
          phoneE164: "+27834449876",
          email: "chloe@example.com",
          noShowCount: 0,
          completedVisits: 2,
          nailNotes: "Medium coffin Gel-X, bridal micro-French fan.",
        },
        subtotalCents: 57000,
        discountCents: 0,
        totalCents: 57000,
        depositRequiredCents: 28500,
        nonRefundableCents: 10000,
        amountPaidCents: 57000,
        balanceDueCents: 0,
        refundDueCents: 0,
        rescheduleCount: 0,
        clientNotes: "Paid full amount upfront via PayFast.",
        popImageUrl: null,
        paymentMethod: "PAYFAST",
        waReminderLink: buildWaMeLink(
          "+27834449876",
          "Hi Chloe! Reminder for your Soft Gel Extensions appointment at Velvet & Gloss Nail Studio (Ref: NAILS-7M2Q9). Can't wait to see you!"
        ),
      },
    ];
  }
  return globalForDemo.__demoBookings;
}

function getDemoThreads() {
  if (!globalForDemo.__demoThreads) {
    globalForDemo.__demoThreads = new Map();
  }
  return globalForDemo.__demoThreads;
}

function generateReferenceCode(prefix: string): string {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `${prefix}${rand}`;
}

function generateManageToken(): string {
  return crypto.randomBytes(18).toString("base64url");
}

// ============================================================================
// Public Catalog & Availability Services
// ============================================================================

export async function getSalonCatalog(): Promise<{
  mode: "DATABASE" | "DEMO";
  settings: SalonSettingsDTO;
  services: CatalogService[];
  addons: CatalogAddon[];
  lookbook: CatalogLookbookItem[];
}> {
  if (!isDatabaseConfigured()) {
    return {
      mode: "DEMO",
      settings: demoSettings,
      services: demoServices,
      addons: demoAddons,
      lookbook: demoLookbook,
    };
  }

  const db = getDb();
  const [settingsRow, serviceRows, addonRows, lookbookRows] = await Promise.all([
    db.query.salonSettings.findFirst(),
    db.query.services.findMany({
      where: eq(services.isActive, true),
      orderBy: [asc(services.sortOrder), asc(services.name)],
    }),
    db.query.serviceAddons.findMany({
      where: eq(serviceAddons.isActive, true),
      orderBy: [asc(serviceAddons.sortOrder), asc(serviceAddons.name)],
    }),
    db.query.lookbookItems.findMany({
      where: eq(lookbookItems.isFeatured, true),
      orderBy: [asc(lookbookItems.sortOrder)],
    }),
  ]);

  return {
    mode: "DATABASE",
    settings: settingsRow
      ? {
          salonName: settingsRow.salonName,
          tagline: settingsRow.tagline,
          timezone: settingsRow.timezone,
          currency: settingsRow.currency,
          address: settingsRow.address,
          whatsappPhoneE164: settingsRow.whatsappPhoneE164,
          instagramHandle: settingsRow.instagramHandle,
          softLockHours: settingsRow.softLockHours,
          cleanupBufferMinutes: settingsRow.cleanupBufferMinutes,
          slotIntervalMinutes: settingsRow.slotIntervalMinutes,
          minLeadTimeMinutes: settingsRow.minLeadTimeMinutes,
          rescheduleCutoffHours: settingsRow.rescheduleCutoffHours,
          maxSelfReschedules: settingsRow.maxSelfReschedules,
          depositType: settingsRow.depositType,
          depositValue: settingsRow.depositValue,
          nonRefundableAmountCents: settingsRow.nonRefundableAmountCents,
          eftBankName: settingsRow.eftBankName,
          eftAccountHolder: settingsRow.eftAccountHolder,
          eftAccountNumber: settingsRow.eftAccountNumber,
          eftBranchCode: settingsRow.eftBranchCode,
          eftReferencePrefix: settingsRow.eftReferencePrefix,
          loyaltyVisitsRequired: settingsRow.loyaltyVisitsRequired,
          loyaltyDiscountPercent: settingsRow.loyaltyDiscountPercent,
          whatsappCoexistencePauseMinutes: settingsRow.whatsappCoexistencePauseMinutes,
        }
      : demoSettings,
    services: serviceRows.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      description: s.description,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
      imageUrl: s.imageUrl,
    })),
    addons: addonRows.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      durationMinutes: a.durationMinutes,
      priceCents: a.priceCents,
    })),
    lookbook: lookbookRows.map((l) => ({
      id: l.id,
      title: l.title,
      caption: l.caption,
      imageUrl: l.imageUrl,
      tags: l.tags ?? [],
      baseServiceId: l.baseServiceId,
      addonIds: l.addonIds ?? [],
    })),
  };
}

export async function getAvailableSlotsForDate(params: {
  dateYmd: string;
  serviceId: string;
  addonIds?: string[];
  excludeBookingId?: string;
}): Promise<{
  dateYmd: string;
  timezone: string;
  totalDurationMinutes: number;
  cleanupBufferMinutes: number;
  slots: TimeSlot[];
}> {
  const catalog = await getSalonCatalog();
  const baseService = catalog.services.find((s) => s.id === params.serviceId);
  if (!baseService) {
    throw new Error("Selected service not found.");
  }
  const chosenAddons = catalog.addons.filter((a) =>
    (params.addonIds ?? []).includes(a.id)
  );
  const totalDurationMinutes =
    baseService.durationMinutes +
    chosenAddons.reduce((sum, a) => sum + a.durationMinutes, 0);

  const dayOfWeek = getDayOfWeekInTimezone(params.dateYmd, catalog.settings.timezone);
  const now = new Date();

  if (!isDatabaseConfigured()) {
    const workingDay = demoWorkingHours.find((w) => w.dayOfWeek === dayOfWeek);
    const activeBusy = getDemoBookings()
      .filter((b) => b.id !== params.excludeBookingId)
      .filter((b) =>
        isBookingActivelyBlocking(
          {
            startAt: new Date(b.startAt),
            bufferEndAt: new Date(b.bufferEndAt),
            status: b.status,
            softLockExpiresAt: b.softLockExpiresAt ? new Date(b.softLockExpiresAt) : null,
          },
          now
        )
      )
      .map((b) => ({ startAt: new Date(b.startAt), endAt: new Date(b.bufferEndAt) }));

    const slots = computeAvailableSlots({
      dateYmd: params.dateYmd,
      timezone: catalog.settings.timezone,
      workingDay,
      serviceDurationMinutes: totalDurationMinutes,
      cleanupBufferMinutes: catalog.settings.cleanupBufferMinutes,
      slotIntervalMinutes: catalog.settings.slotIntervalMinutes,
      minLeadTimeMinutes: catalog.settings.minLeadTimeMinutes,
      busyIntervals: activeBusy,
      now,
    });

    return {
      dateYmd: params.dateYmd,
      timezone: catalog.settings.timezone,
      totalDurationMinutes,
      cleanupBufferMinutes: catalog.settings.cleanupBufferMinutes,
      slots,
    };
  }

  const db = getDb();
  const primaryStaff = await db.query.staff.findFirst({
    where: eq(staff.isActive, true),
  });
  if (!primaryStaff) {
    throw new Error("No active nail technician configured. Run db:seed first.");
  }

  const dayStartApprox = subHours(new Date(`${params.dateYmd}T00:00:00Z`), 4);
  const dayEndApprox = addHours(new Date(`${params.dateYmd}T23:59:59Z`), 4);

  const [workingDayRow, bookingRows, blockRows] = await Promise.all([
    db.query.workingHours.findFirst({
      where: and(
        eq(workingHours.staffId, primaryStaff.id),
        eq(workingHours.dayOfWeek, dayOfWeek)
      ),
    }),
    db.query.bookings.findMany({
      where: and(
        eq(bookings.staffId, primaryStaff.id),
        gte(bookings.bufferEndAt, dayStartApprox),
        lte(bookings.startAt, dayEndApprox)
      ),
    }),
    db.query.blockedSlots.findMany({
      where: and(
        eq(blockedSlots.staffId, primaryStaff.id),
        gte(blockedSlots.endAt, dayStartApprox),
        lte(blockedSlots.startAt, dayEndApprox)
      ),
    }),
  ]);

  const busyIntervals = [
    ...bookingRows
      .filter((b) => b.id !== params.excludeBookingId)
      .filter((b) => isBookingActivelyBlocking(b, now))
      .map((b) => ({ startAt: b.startAt, endAt: b.bufferEndAt })),
    ...blockRows.map((blk) => ({ startAt: blk.startAt, endAt: blk.endAt })),
  ];

  const slots = computeAvailableSlots({
    dateYmd: params.dateYmd,
    timezone: catalog.settings.timezone,
    workingDay: workingDayRow,
    serviceDurationMinutes: totalDurationMinutes,
    cleanupBufferMinutes: catalog.settings.cleanupBufferMinutes,
    slotIntervalMinutes: catalog.settings.slotIntervalMinutes,
    minLeadTimeMinutes: catalog.settings.minLeadTimeMinutes,
    busyIntervals,
    now,
  });

  return {
    dateYmd: params.dateYmd,
    timezone: catalog.settings.timezone,
    totalDurationMinutes,
    cleanupBufferMinutes: catalog.settings.cleanupBufferMinutes,
    slots,
  };
}

// ============================================================================
// Booking Creation (5-Hour Configurable Soft Lock)
// ============================================================================

export interface CreateBookingInput {
  serviceId: string;
  addonIds?: string[];
  startIso: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string | null;
  promoCode?: string | null;
  clientNotes?: string | null;
  source?: "WEB" | "WHATSAPP" | "ADMIN";
}

export async function createSoftLockBooking(
  input: CreateBookingInput
): Promise<{ booking: BookingDetailDTO; pricing: PriceBreakdown }> {
  const catalog = await getSalonCatalog();
  const baseService = catalog.services.find((s) => s.id === input.serviceId);
  if (!baseService) {
    throw new Error("Selected service not found.");
  }

  const chosenAddons = catalog.addons.filter((a) =>
    (input.addonIds ?? []).includes(a.id)
  );
  const phoneE164 = normalizePhoneToE164(input.clientPhone);
  if (!phoneE164 || phoneE164.length < 10) {
    throw new Error("Please provide a valid WhatsApp phone number (e.g. 082 123 4567).");
  }

  const startAt = new Date(input.startIso);
  if (Number.isNaN(startAt.getTime())) {
    throw new Error("Invalid appointment start time.");
  }

  const totalDurationMinutes =
    baseService.durationMinutes +
    chosenAddons.reduce((sum, a) => sum + a.durationMinutes, 0);
  const endAt = addMinutes(startAt, totalDurationMinutes);
  const bufferEndAt = addMinutes(endAt, catalog.settings.cleanupBufferMinutes);
  const now = new Date();
  const softLockExpiresAt = addHours(now, catalog.settings.softLockHours);

  // Validate slot is genuinely free right now
  const dateYmd = startAt.toISOString().slice(0, 10);
  const avail = await getAvailableSlotsForDate({
    dateYmd,
    serviceId: baseService.id,
    addonIds: chosenAddons.map((a) => a.id),
  });
  const matchingSlot = avail.slots.find(
    (s) => Math.abs(new Date(s.startIso).getTime() - startAt.getTime()) < 60_000
  );
  if (!matchingSlot && input.source !== "ADMIN") {
    throw new Error("That time slot was just taken or is outside working hours. Please pick another slot.");
  }

  // Compute pricing (with promo & loyalty check)
  let promoMatch: { id: string; discountType: "PERCENT" | "FLAT"; discountValue: number; minSpendCents: number } | null = null;
  let completedVisits = 0;

  if (!isDatabaseConfigured()) {
    if (input.promoCode?.trim().toUpperCase() === "GLOW10") {
      promoMatch = {
        id: "promo-glow10",
        discountType: "PERCENT",
        discountValue: 10,
        minSpendCents: 25000,
      };
    }

    const pricing = calculateBookingPrice({
      baseServicePriceCents: baseService.priceCents,
      baseServiceDurationMinutes: baseService.durationMinutes,
      addons: chosenAddons,
      policy: catalog.settings,
      promo: promoMatch,
      clientCompletedVisits: completedVisits,
    });

    const referenceCode = generateReferenceCode(catalog.settings.eftReferencePrefix);
    const manageToken = generateManageToken();

    const booking: BookingDetailDTO = {
      id: crypto.randomUUID(),
      referenceCode,
      manageToken,
      status: input.source === "ADMIN" ? "CONFIRMED" : "PENDING_PAYMENT",
      source: input.source ?? "WEB",
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      bufferEndAt: bufferEndAt.toISOString(),
      softLockExpiresAt: input.source === "ADMIN" ? null : softLockExpiresAt.toISOString(),
      isExpiredSoftLock: false,
      service: baseService,
      addons: chosenAddons,
      client: {
        id: crypto.randomUUID(),
        name: input.clientName.trim(),
        phoneE164,
        email: input.clientEmail?.trim() || null,
        noShowCount: 0,
        completedVisits: 0,
        nailNotes: null,
      },
      subtotalCents: pricing.subtotalCents,
      discountCents: pricing.discountCents,
      totalCents: pricing.totalCents,
      depositRequiredCents: pricing.depositRequiredCents,
      nonRefundableCents: pricing.nonRefundableCents,
      amountPaidCents: 0,
      balanceDueCents: pricing.totalCents,
      refundDueCents: 0,
      rescheduleCount: 0,
      clientNotes: input.clientNotes?.trim() || null,
      popImageUrl: null,
      paymentMethod: null,
      waReminderLink: buildWaMeLink(
        phoneE164,
        `Hi ${input.clientName.trim()}! Reminder about your ${baseService.name} at ${catalog.settings.salonName} (Ref: ${referenceCode}).`
      ),
    };

    getDemoBookings().unshift(booking);
    return { booking, pricing };
  }

  // Real Neon Postgres persistence
  const db = getDb();
  const primaryStaff = await db.query.staff.findFirst({
    where: eq(staff.isActive, true),
  });
  if (!primaryStaff) {
    throw new Error("No active staff configured.");
  }

  // Upsert client by E.164 phone
  let clientRow = await db.query.clients.findFirst({
    where: eq(clients.phoneE164, phoneE164),
  });
  if (!clientRow) {
    const [inserted] = await db
      .insert(clients)
      .values({
        phoneE164,
        name: input.clientName.trim(),
        email: input.clientEmail?.trim() || null,
      })
      .returning();
    clientRow = inserted;
  } else {
    completedVisits = clientRow.completedVisits;
  }

  if (input.promoCode?.trim()) {
    const codeUpper = input.promoCode.trim().toUpperCase();
    const foundPromo = await db.query.promoCodes.findFirst({
      where: and(eq(promoCodes.code, codeUpper), eq(promoCodes.isActive, true)),
    });
    if (
      foundPromo &&
      (!foundPromo.expiresAt || foundPromo.expiresAt > now) &&
      (!foundPromo.maxUses || foundPromo.currentUses < foundPromo.maxUses)
    ) {
      promoMatch = foundPromo;
    }
  }

  const pricing = calculateBookingPrice({
    baseServicePriceCents: baseService.priceCents,
    baseServiceDurationMinutes: baseService.durationMinutes,
    addons: chosenAddons,
    policy: catalog.settings,
    promo: promoMatch,
    clientCompletedVisits: completedVisits,
  });

  const referenceCode = generateReferenceCode(catalog.settings.eftReferencePrefix);
  const manageToken = generateManageToken();

  const [created] = await db
    .insert(bookings)
    .values({
      referenceCode,
      manageToken,
      staffId: primaryStaff.id,
      clientId: clientRow.id,
      serviceId: baseService.id,
      promoCodeId: promoMatch?.id ?? null,
      startAt,
      endAt,
      bufferEndAt,
      status: input.source === "ADMIN" ? "CONFIRMED" : "PENDING_PAYMENT",
      source: input.source ?? "WEB",
      softLockExpiresAt: input.source === "ADMIN" ? null : softLockExpiresAt,
      subtotalCents: pricing.subtotalCents,
      discountCents: pricing.discountCents,
      totalCents: pricing.totalCents,
      depositRequiredCents: pricing.depositRequiredCents,
      nonRefundableCents: pricing.nonRefundableCents,
      clientNotes: input.clientNotes?.trim() || null,
      confirmedAt: input.source === "ADMIN" ? now : null,
    })
    .returning();

  if (chosenAddons.length > 0) {
    await db.insert(bookingAddons).values(
      chosenAddons.map((a) => ({
        bookingId: created.id,
        addonId: a.id,
        addonName: a.name,
        durationMinutes: a.durationMinutes,
        priceCents: a.priceCents,
      }))
    );
  }

  const detail = await getBookingByToken(manageToken);
  if (!detail) {
    throw new Error("Failed to load created booking.");
  }
  return { booking: detail, pricing };
}

// ============================================================================
// Booking Lookup, PoP Upload, PayFast Auto-Confirm & Admin Transitions
// ============================================================================

export async function getBookingByToken(token: string): Promise<BookingDetailDTO | null> {
  if (!isDatabaseConfigured()) {
    const found = getDemoBookings().find((b) => b.manageToken === token || b.id === token || b.referenceCode === token);
    if (!found) return null;
    const isExpired =
      (found.status === "PENDING_PAYMENT" || found.status === "PENDING_APPROVAL") &&
      Boolean(found.softLockExpiresAt && new Date(found.softLockExpiresAt) < new Date());
    return { ...found, isExpiredSoftLock: isExpired };
  }

  const db = getDb();
  const row = await db.query.bookings.findFirst({
    where: eq(bookings.manageToken, token),
  });
  if (!row) return null;
  return hydrateBookingRow(row);
}

export async function getBookingById(id: string): Promise<BookingDetailDTO | null> {
  if (!isDatabaseConfigured()) {
    return getDemoBookings().find((b) => b.id === id) ?? null;
  }
  const db = getDb();
  const row = await db.query.bookings.findFirst({ where: eq(bookings.id, id) });
  if (!row) return null;
  return hydrateBookingRow(row);
}

async function hydrateBookingRow(
  row: typeof bookings.$inferSelect
): Promise<BookingDetailDTO> {
  const db = getDb();
  const [clientRow, serviceRow, addonRows, txRows, settingsRow] = await Promise.all([
    db.query.clients.findFirst({ where: eq(clients.id, row.clientId) }),
    db.query.services.findFirst({ where: eq(services.id, row.serviceId) }),
    db.query.bookingAddons.findMany({ where: eq(bookingAddons.bookingId, row.id) }),
    db.query.paymentTransactions.findMany({
      where: eq(paymentTransactions.bookingId, row.id),
      orderBy: [desc(paymentTransactions.createdAt)],
    }),
    db.query.salonSettings.findFirst(),
  ]);

  const latestTx = txRows[0];
  const isExpiredSoftLock =
    (row.status === "PENDING_PAYMENT" || row.status === "PENDING_APPROVAL") &&
    Boolean(row.softLockExpiresAt && row.softLockExpiresAt < new Date());

  const salonName = settingsRow?.salonName ?? demoSettings.salonName;
  const clientName = clientRow?.name ?? "Client";
  const clientPhone = clientRow?.phoneE164 ?? "";

  return {
    id: row.id,
    referenceCode: row.referenceCode,
    manageToken: row.manageToken,
    status: row.status,
    source: row.source,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    bufferEndAt: row.bufferEndAt.toISOString(),
    softLockExpiresAt: row.softLockExpiresAt ? row.softLockExpiresAt.toISOString() : null,
    isExpiredSoftLock,
    service: {
      id: serviceRow?.id ?? row.serviceId,
      name: serviceRow?.name ?? "Nail Service",
      durationMinutes: serviceRow?.durationMinutes ?? 60,
      priceCents: serviceRow?.priceCents ?? row.subtotalCents,
    },
    addons: addonRows.map((a) => ({
      id: a.addonId,
      name: a.addonName,
      durationMinutes: a.durationMinutes,
      priceCents: a.priceCents,
    })),
    client: {
      id: clientRow?.id ?? row.clientId,
      name: clientName,
      phoneE164: clientPhone,
      email: clientRow?.email ?? null,
      noShowCount: clientRow?.noShowCount ?? 0,
      completedVisits: clientRow?.completedVisits ?? 0,
      nailNotes: clientRow?.nailNotes ?? null,
    },
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    depositRequiredCents: row.depositRequiredCents,
    nonRefundableCents: row.nonRefundableCents,
    amountPaidCents: row.amountPaidCents,
    balanceDueCents: Math.max(0, row.totalCents - row.amountPaidCents),
    refundDueCents: row.refundDueCents,
    rescheduleCount: row.rescheduleCount,
    clientNotes: row.clientNotes,
    popImageUrl: latestTx?.popImageUrl ?? null,
    paymentMethod: latestTx?.method ?? null,
    waReminderLink: buildWaMeLink(
      clientPhone,
      `Hi ${clientName}! Friendly reminder for your ${serviceRow?.name ?? "nail"} appointment at ${salonName} (Ref: ${row.referenceCode}). See you soon!`
    ),
  };
}

export async function attachEftProofOfPayment(params: {
  bookingId: string;
  popImageUrl: string;
  claimedAmountCents?: number;
}): Promise<BookingDetailDTO> {
  if (!isDatabaseConfigured()) {
    const target = getDemoBookings().find((b) => b.id === params.bookingId);
    if (!target) throw new Error("Booking not found.");
    target.status = "PENDING_APPROVAL";
    target.popImageUrl = params.popImageUrl;
    target.paymentMethod = "EFT";
    return target;
  }

  const db = getDb();
  const row = await db.query.bookings.findFirst({ where: eq(bookings.id, params.bookingId) });
  if (!row) throw new Error("Booking not found.");

  await db.insert(paymentTransactions).values({
    bookingId: row.id,
    paymentReference: `${row.referenceCode}-EFT-${Date.now().toString().slice(-4)}`,
    method: "EFT",
    status: "PROOF_UPLOADED",
    amountCents: params.claimedAmountCents ?? row.depositRequiredCents,
    popImageUrl: params.popImageUrl,
  });

  await db
    .update(bookings)
    .set({ status: "PENDING_APPROVAL", updatedAt: new Date() })
    .where(eq(bookings.id, row.id));

  const updated = await getBookingById(row.id);
  if (!updated) throw new Error("Booking reload failed.");
  return updated;
}

export async function confirmBookingFromPayFast(params: {
  bookingId: string;
  paymentReference: string;
  payfastPaymentId: string;
  amountGrossCents: number;
  rawPayload: Record<string, string>;
}): Promise<BookingDetailDTO | null> {
  if (!isDatabaseConfigured()) {
    const target = getDemoBookings().find((b) => b.id === params.bookingId);
    if (!target) return null;
    target.status = "CONFIRMED";
    target.amountPaidCents += params.amountGrossCents;
    target.balanceDueCents = Math.max(0, target.totalCents - target.amountPaidCents);
    target.softLockExpiresAt = null;
    target.paymentMethod = "PAYFAST";
    return target;
  }

  const db = getDb();
  // Idempotency guard: ignore duplicate ITNs for the same pf_payment_id
  const existingTx = await db.query.paymentTransactions.findFirst({
    where: eq(paymentTransactions.payfastPaymentId, params.payfastPaymentId),
  });
  if (existingTx) {
    return getBookingById(existingTx.bookingId);
  }

  const row = await db.query.bookings.findFirst({ where: eq(bookings.id, params.bookingId) });
  if (!row) return null;

  const now = new Date();
  await db.insert(paymentTransactions).values({
    bookingId: row.id,
    paymentReference: params.paymentReference || `${row.referenceCode}-PF-${Date.now()}`,
    method: "PAYFAST",
    status: "COMPLETE",
    amountCents: params.amountGrossCents,
    isFullPaymentIntent: params.amountGrossCents >= row.totalCents,
    payfastPaymentId: params.payfastPaymentId,
    verifiedAt: now,
    rawPayload: params.rawPayload,
  });

  await db
    .update(bookings)
    .set({
      status: "CONFIRMED",
      amountPaidCents: row.amountPaidCents + params.amountGrossCents,
      softLockExpiresAt: null,
      confirmedAt: now,
      updatedAt: now,
    })
    .where(eq(bookings.id, row.id));

  return getBookingById(row.id);
}

export async function approveOrDeclineBooking(params: {
  bookingId: string;
  decision: "APPROVE" | "DECLINE";
  approvedAmountCents?: number;
  adminNotes?: string;
}): Promise<BookingDetailDTO> {
  if (!isDatabaseConfigured()) {
    const target = getDemoBookings().find((b) => b.id === params.bookingId);
    if (!target) throw new Error("Booking not found.");
    if (params.decision === "APPROVE") {
      const paid = params.approvedAmountCents ?? target.depositRequiredCents;
      target.status = "CONFIRMED";
      target.amountPaidCents = Math.max(target.amountPaidCents, paid);
      target.balanceDueCents = Math.max(0, target.totalCents - target.amountPaidCents);
      target.softLockExpiresAt = null;
    } else {
      target.status = "DECLINED";
      target.softLockExpiresAt = null;
    }
    return target;
  }

  const db = getDb();
  const row = await db.query.bookings.findFirst({ where: eq(bookings.id, params.bookingId) });
  if (!row) throw new Error("Booking not found.");
  const now = new Date();

  if (params.decision === "APPROVE") {
    const paid = params.approvedAmountCents ?? row.depositRequiredCents;
    await db
      .update(bookings)
      .set({
        status: "CONFIRMED",
        amountPaidCents: Math.max(row.amountPaidCents, paid),
        softLockExpiresAt: null,
        confirmedAt: now,
        adminNotes: params.adminNotes ?? row.adminNotes,
        updatedAt: now,
      })
      .where(eq(bookings.id, row.id));

    await db
      .update(paymentTransactions)
      .set({ status: "COMPLETE", verifiedAt: now })
      .where(
        and(
          eq(paymentTransactions.bookingId, row.id),
          eq(paymentTransactions.status, "PROOF_UPLOADED")
        )
      );
  } else {
    await db
      .update(bookings)
      .set({
        status: "DECLINED",
        softLockExpiresAt: null,
        adminNotes: params.adminNotes ?? row.adminNotes,
        updatedAt: now,
      })
      .where(eq(bookings.id, row.id));
  }

  const updated = await getBookingById(row.id);
  if (!updated) throw new Error("Failed to reload booking.");
  return updated;
}

export async function rescheduleBookingByToken(params: {
  manageToken: string;
  newStartIso: string;
}): Promise<BookingDetailDTO> {
  const catalog = await getSalonCatalog();
  const existing = await getBookingByToken(params.manageToken);
  if (!existing) throw new Error("Booking not found.");

  const now = new Date();
  const hoursUntilStart =
    (new Date(existing.startAt).getTime() - now.getTime()) / (1000 * 60 * 60);

  if (existing.status === "CONFIRMED") {
    if (hoursUntilStart < catalog.settings.rescheduleCutoffHours) {
      throw new Error(
        `Self-rescheduling is locked within ${catalog.settings.rescheduleCutoffHours} hours of your appointment. Please message us on WhatsApp.`
      );
    }
    if (existing.rescheduleCount >= catalog.settings.maxSelfReschedules) {
      throw new Error(
        `You have already used your ${catalog.settings.maxSelfReschedules} self-service reschedule. Please message us on WhatsApp.`
      );
    }
  }

  const newStart = new Date(params.newStartIso);
  const totalMinutes =
    existing.service.durationMinutes +
    existing.addons.reduce((sum, a) => sum + a.durationMinutes, 0);
  const newEnd = addMinutes(newStart, totalMinutes);
  const newBufferEnd = addMinutes(newEnd, catalog.settings.cleanupBufferMinutes);

  if (!isDatabaseConfigured()) {
    const target = getDemoBookings().find((b) => b.id === existing.id);
    if (!target) throw new Error("Booking not found.");
    target.startAt = newStart.toISOString();
    target.endAt = newEnd.toISOString();
    target.bufferEndAt = newBufferEnd.toISOString();
    target.rescheduleCount += 1;
    return target;
  }

  const db = getDb();
  await db
    .update(bookings)
    .set({
      startAt: newStart,
      endAt: newEnd,
      bufferEndAt: newBufferEnd,
      rescheduleCount: existing.rescheduleCount + 1,
      updatedAt: now,
    })
    .where(eq(bookings.id, existing.id));

  const updated = await getBookingById(existing.id);
  if (!updated) throw new Error("Booking reload failed.");
  return updated;
}

export async function cancelOrMarkNoShow(params: {
  bookingId: string;
  outcome: "CANCELLED" | "NO_SHOW";
}): Promise<BookingDetailDTO> {
  const catalog = await getSalonCatalog();
  const existing = await getBookingById(params.bookingId);
  if (!existing) throw new Error("Booking not found.");

  const now = new Date();
  const hoursUntilStart =
    (new Date(existing.startAt).getTime() - now.getTime()) / (1000 * 60 * 60);
  const isWithinCutoffOrNoShow =
    params.outcome === "NO_SHOW" ||
    hoursUntilStart < catalog.settings.rescheduleCutoffHours;

  const ledger = calculateCancellationLedger({
    amountPaidCents: existing.amountPaidCents,
    nonRefundableCents: existing.nonRefundableCents,
    isWithinCutoffOrNoShow,
  });

  if (!isDatabaseConfigured()) {
    const target = getDemoBookings().find((b) => b.id === existing.id);
    if (!target) throw new Error("Booking not found.");
    target.status = params.outcome;
    target.refundDueCents = ledger.refundDueCents;
    target.softLockExpiresAt = null;
    if (params.outcome === "NO_SHOW") {
      target.client.noShowCount += 1;
    }
    return target;
  }

  const db = getDb();
  await db
    .update(bookings)
    .set({
      status: params.outcome,
      refundDueCents: ledger.refundDueCents,
      softLockExpiresAt: null,
      cancelledAt: now,
      updatedAt: now,
    })
    .where(eq(bookings.id, existing.id));

  if (params.outcome === "NO_SHOW") {
    await db
      .update(clients)
      .set({ noShowCount: existing.client.noShowCount + 1, updatedAt: now })
      .where(eq(clients.id, existing.client.id));
  }

  const updated = await getBookingById(existing.id);
  if (!updated) throw new Error("Failed to reload booking.");
  return updated;
}

export async function expireStaleSoftLocks(): Promise<{ expiredCount: number }> {
  const now = new Date();
  if (!isDatabaseConfigured()) {
    let count = 0;
    for (const b of getDemoBookings()) {
      if (
        (b.status === "PENDING_PAYMENT" || b.status === "PENDING_APPROVAL") &&
        b.softLockExpiresAt &&
        new Date(b.softLockExpiresAt) < now
      ) {
        b.status = "EXPIRED";
        count += 1;
      }
    }
    return { expiredCount: count };
  }

  const db = getDb();
  const expired = await db
    .update(bookings)
    .set({ status: "EXPIRED", updatedAt: now })
    .where(
      and(
        inArray(bookings.status, ["PENDING_PAYMENT", "PENDING_APPROVAL"]),
        lte(bookings.softLockExpiresAt, now)
      )
    )
    .returning({ id: bookings.id });

  return { expiredCount: expired.length };
}

export async function getAdminDashboardSummary() {
  const catalog = await getSalonCatalog();
  const now = new Date();

  let allBookings: BookingDetailDTO[] = [];
  if (!isDatabaseConfigured()) {
    allBookings = [...getDemoBookings()];
  } else {
    const db = getDb();
    const rows = await db.query.bookings.findMany({
      orderBy: [desc(bookings.startAt)],
      limit: 100,
    });
    allBookings = await Promise.all(rows.map((r) => hydrateBookingRow(r)));
  }

  const pendingApprovals = allBookings.filter(
    (b) =>
      (b.status === "PENDING_APPROVAL" || b.status === "PENDING_PAYMENT") &&
      !b.isExpiredSoftLock
  );
  const upcomingConfirmed = allBookings
    .filter((b) => b.status === "CONFIRMED" && new Date(b.endAt) >= now)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

  const totalCollectedCents = allBookings.reduce((sum, b) => sum + b.amountPaidCents, 0);
  const totalBalanceDueCents = upcomingConfirmed.reduce(
    (sum, b) => sum + b.balanceDueCents,
    0
  );
  const totalRefundDueCents = allBookings.reduce((sum, b) => sum + b.refundDueCents, 0);
  const noShowCount = allBookings.filter((b) => b.status === "NO_SHOW").length;

  return {
    mode: catalog.mode,
    settings: catalog.settings,
    stats: {
      pendingCount: pendingApprovals.length,
      upcomingConfirmedCount: upcomingConfirmed.length,
      totalCollectedCents,
      totalCollectedFormatted: formatZar(totalCollectedCents),
      totalBalanceDueCents,
      totalBalanceDueFormatted: formatZar(totalBalanceDueCents),
      totalRefundDueCents,
      totalRefundDueFormatted: formatZar(totalRefundDueCents),
      noShowCount,
    },
    pendingApprovals,
    upcomingConfirmed,
    recentBookings: allBookings.slice(0, 25),
  };
}

// ============================================================================
// WhatsApp Thread & Coexistence Bot-Pause State
// ============================================================================

export async function pauseWhatsAppBotForOwnerTakeover(phoneE164: string) {
  const catalog = await getSalonCatalog();
  const pauseUntil = addMinutes(
    new Date(),
    catalog.settings.whatsappCoexistencePauseMinutes
  );

  if (!isDatabaseConfigured()) {
    const threads = getDemoThreads();
    const prev = threads.get(phoneE164) ?? {};
    threads.set(phoneE164, { ...prev, botPausedUntil: pauseUntil });
    return { pausedUntil: pauseUntil };
  }

  const db = getDb();
  const existing = await db.query.whatsappThreads.findFirst({
    where: eq(whatsappThreads.phoneE164, phoneE164),
  });
  if (!existing) {
    await db.insert(whatsappThreads).values({
      phoneE164,
      botPausedUntil: pauseUntil,
      pauseReason: "OWNER_COEXISTENCE_REPLY",
    });
  } else {
    await db
      .update(whatsappThreads)
      .set({
        botPausedUntil: pauseUntil,
        pauseReason: "OWNER_COEXISTENCE_REPLY",
        updatedAt: new Date(),
      })
      .where(eq(whatsappThreads.id, existing.id));
  }
  return { pausedUntil: pauseUntil };
}

export async function getWhatsAppThreadState(phoneE164: string): Promise<{
  isBotPaused: boolean;
  botPausedUntil: Date | null;
  withinFree24hWindow: boolean;
  pendingBookingId: string | null;
}> {
  const now = new Date();
  if (!isDatabaseConfigured()) {
    const state = getDemoThreads().get(phoneE164);
    const botPausedUntil = state?.botPausedUntil ?? null;
    return {
      isBotPaused: Boolean(botPausedUntil && botPausedUntil > now),
      botPausedUntil,
      withinFree24hWindow: isWithinFree24hWindow(state?.lastClientMessageAt, now),
      pendingBookingId: state?.pendingBookingId ?? null,
    };
  }

  const db = getDb();
  const row = await db.query.whatsappThreads.findFirst({
    where: eq(whatsappThreads.phoneE164, phoneE164),
  });
  const botPausedUntil = row?.botPausedUntil ?? null;
  return {
    isBotPaused: Boolean(botPausedUntil && botPausedUntil > now),
    botPausedUntil,
    withinFree24hWindow: isWithinFree24hWindow(row?.lastClientMessageAt, now),
    pendingBookingId: row?.conversationState?.pendingBookingId ?? null,
  };
}

export async function touchWhatsAppClientActivity(
  phoneE164: string,
  pendingBookingId?: string
) {
  const now = new Date();
  if (!isDatabaseConfigured()) {
    const threads = getDemoThreads();
    const prev = threads.get(phoneE164) ?? {};
    threads.set(phoneE164, {
      ...prev,
      lastClientMessageAt: now,
      ...(pendingBookingId ? { pendingBookingId } : {}),
    });
    return;
  }

  const db = getDb();
  const existing = await db.query.whatsappThreads.findFirst({
    where: eq(whatsappThreads.phoneE164, phoneE164),
  });
  if (!existing) {
    await db.insert(whatsappThreads).values({
      phoneE164,
      lastClientMessageAt: now,
      conversationState: pendingBookingId ? { pendingBookingId } : {},
    });
  } else {
    await db
      .update(whatsappThreads)
      .set({
        lastClientMessageAt: now,
        ...(pendingBookingId
          ? {
              conversationState: {
                ...existing.conversationState,
                pendingBookingId,
              },
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(whatsappThreads.id, existing.id));
  }
}

export async function findLatestPendingBookingByPhone(
  phoneE164: string
): Promise<BookingDetailDTO | null> {
  if (!isDatabaseConfigured()) {
    return (
      getDemoBookings().find(
        (b) =>
          b.client.phoneE164 === phoneE164 &&
          (b.status === "PENDING_PAYMENT" || b.status === "PENDING_APPROVAL") &&
          !b.isExpiredSoftLock
      ) ?? null
    );
  }

  const db = getDb();
  const clientRow = await db.query.clients.findFirst({
    where: eq(clients.phoneE164, phoneE164),
  });
  if (!clientRow) return null;

  const row = await db.query.bookings.findFirst({
    where: and(
      eq(bookings.clientId, clientRow.id),
      inArray(bookings.status, ["PENDING_PAYMENT", "PENDING_APPROVAL"])
    ),
    orderBy: [desc(bookings.createdAt)],
  });
  if (!row) return null;
  return hydrateBookingRow(row);
}
