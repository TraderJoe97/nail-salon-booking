import {
  getDb,
  salonSettings,
  staff,
  workingHours,
  services,
  serviceAddons,
  lookbookItems,
  promoCodes,
} from "./index";

async function seed() {
  const db = getDb();
  console.log("Seeding Nail Salon database...");

  // 1. Salon Settings (single row id = 1)
  await db
    .insert(salonSettings)
    .values({
      id: 1,
      salonName: "Velvet & Gloss Nail Studio",
      tagline: "Bespoke BIAB, gel overlays & sculpted nail artistry in Joburg",
      timezone: "Africa/Johannesburg",
      currency: "ZAR",
      address: "Sandton, Johannesburg",
      whatsappPhoneE164: process.env.WHATSAPP_BUSINESS_PHONE_E164 || "+27820000000",
      softLockHours: 5,
      cleanupBufferMinutes: 15,
      slotIntervalMinutes: 30,
      rescheduleCutoffHours: 24,
      depositType: "PERCENT",
      depositValue: 50,
      nonRefundableAmountCents: 10000, // R100 non-refundable no-show fee
      loyaltyVisitsRequired: 5,
      loyaltyDiscountPercent: 15,
      whatsappCoexistencePauseMinutes: 120,
    })
    .onConflictDoNothing();

  // 2. Solo Owner Staff Member (multi-staff ready)
  const ownerEmail =
    (process.env.ADMIN_ALLOWLIST_EMAILS || "owner@velvetandgloss.co.za")
      .split(",")[0]
      .trim() || "owner@velvetandgloss.co.za";

  const [owner] = await db
    .insert(staff)
    .values({
      name: "Studio Owner",
      email: ownerEmail,
      role: "OWNER",
      bio: "Certified Nail Technician specializing in healthy natural nails, BIAB overlays, and custom nail art.",
      isActive: true,
    })
    .onConflictDoNothing()
    .returning();

  const staffRow =
    owner ??
    (await db.query.staff.findFirst());

  if (!staffRow) {
    throw new Error("Failed to seed or locate primary staff member.");
  }

  // 3. Weekly Working Hours (Tue-Sat open, Mon/Sun closed or Mon open)
  const schedule = [
    { dayOfWeek: 0, isOpen: false, startTime: "09:00", endTime: "14:00", breakStart: null, breakEnd: null },
    { dayOfWeek: 1, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
    { dayOfWeek: 2, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
    { dayOfWeek: 3, isOpen: true, startTime: "09:00", endTime: "17:30", breakStart: "13:00", breakEnd: "13:30" },
    { dayOfWeek: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breakStart: "13:00", breakEnd: "13:30" },
    { dayOfWeek: 5, isOpen: true, startTime: "09:00", endTime: "18:00", breakStart: "13:00", breakEnd: "13:30" },
    { dayOfWeek: 6, isOpen: true, startTime: "08:30", endTime: "15:30", breakStart: null, breakEnd: null },
  ];

  for (const row of schedule) {
    await db
      .insert(workingHours)
      .values({ staffId: staffRow.id, ...row })
      .onConflictDoNothing();
  }

  // 4. Base Nail Services (ZAR cents)
  const existingServices = await db.query.services.findMany();
  let insertedServices = existingServices;
  if (existingServices.length === 0) {
    insertedServices = await db
      .insert(services)
      .values([
        {
          staffId: staffRow.id,
          name: "Rubber Base / BIAB Overlay",
          category: "Gel & BIAB",
          description: "Strengthening builder-in-a-bottle overlay on natural nails with Russian cuticle prep and high-gloss gel color.",
          durationMinutes: 60,
          priceCents: 38000,
          sortOrder: 1,
        },
        {
          staffId: staffRow.id,
          name: "Classic Gel Manicure",
          category: "Gel & BIAB",
          description: "Precision nail shaping, gentle cuticle care, long-wear gel polish, and nourishing cuticle oil finish.",
          durationMinutes: 45,
          priceCents: 28000,
          sortOrder: 2,
        },
        {
          staffId: staffRow.id,
          name: "Soft Gel Extensions (Gel-X)",
          category: "Extensions",
          description: "Lightweight, soak-off full-cover soft gel extensions customized to your preferred length and shape.",
          durationMinutes: 90,
          priceCents: 48000,
          sortOrder: 3,
        },
        {
          staffId: staffRow.id,
          name: "Sculpted Acrylic Full Set",
          category: "Extensions",
          description: "Durable custom-sculpted acrylic extensions finished with your choice of single gel color.",
          durationMinutes: 105,
          priceCents: 52000,
          sortOrder: 4,
        },
        {
          staffId: staffRow.id,
          name: "BIAB / Acrylic Fill & Rebalance",
          category: "Maintenance",
          description: "3–4 week infill, structure rebalance, cuticle refresh, and new gel polish color.",
          durationMinutes: 75,
          priceCents: 36000,
          sortOrder: 5,
        },
        {
          staffId: staffRow.id,
          name: "Luxury Gel Pedicure",
          category: "Pedicure",
          description: "Warm botanical soak, exfoliation, heel smoothing, cuticle care, and chip-free gel polish.",
          durationMinutes: 60,
          priceCents: 35000,
          sortOrder: 6,
        },
      ])
      .returning();
  }

  // 5. Stackable Add-ons
  const existingAddons = await db.query.serviceAddons.findMany();
  let insertedAddons = existingAddons;
  if (existingAddons.length === 0) {
    insertedAddons = await db
      .insert(serviceAddons)
      .values([
        {
          name: "Existing Gel / BIAB Soak-Off",
          description: "Safe, damage-free removal of existing product before your new set.",
          durationMinutes: 15,
          priceCents: 8000,
          sortOrder: 1,
        },
        {
          name: "Classic / Micro French Tips",
          description: "Hand-painted crisp white, pastel, or metallic French tips on all 10 nails.",
          durationMinutes: 20,
          priceCents: 9000,
          sortOrder: 2,
        },
        {
          name: "Glazed Donut / Pearl Chrome",
          description: "Mirror-finish pearl or aurora chrome glaze buffed over your base shade.",
          durationMinutes: 15,
          priceCents: 7500,
          sortOrder: 3,
        },
        {
          name: "Nail Art — Tier 1 (Minimal)",
          description: "Minimalist lines, hearts, dots, or accent foils on 2–4 nails.",
          durationMinutes: 15,
          priceCents: 8000,
          sortOrder: 4,
        },
        {
          name: "Nail Art — Tier 2 (Bespoke / 3D)",
          description: "Detailed hand-painted art, blooming gel, aura nails, or 3D charms across all nails.",
          durationMinutes: 30,
          priceCents: 16000,
          sortOrder: 5,
        },
        {
          name: "Single Nail Repair / Extension",
          description: "Silk wrap or sculpted tip repair per broken nail.",
          durationMinutes: 10,
          priceCents: 4500,
          sortOrder: 6,
        },
      ])
      .returning();
  }

  // 6. Lookbook Items ("Book this look")
  const existingLookbook = await db.query.lookbookItems.findMany();
  if (existingLookbook.length === 0 && insertedServices.length >= 3 && insertedAddons.length >= 4) {
    await db.insert(lookbookItems).values([
      {
        title: "Milky Glazed Almond",
        caption: "Soft milky BIAB overlay finished with pearl glazed-donut chrome.",
        imageUrl: "https://images.unsplash.com/photo-1604654894610-df63bc536371?w=800&q=80",
        tags: ["BIAB", "Chrome", "Clean Girl"],
        baseServiceId: insertedServices[0].id,
        addonIds: [insertedAddons[2].id],
        sortOrder: 1,
      },
      {
        title: "Rosewater Micro French",
        caption: "Sheer blush Gel-X extensions with ultra-fine crisp white micro-French tips.",
        imageUrl: "https://images.unsplash.com/photo-1632345031435-8727f6897d53?w=800&q=80",
        tags: ["Gel-X", "French", "Bridal"],
        baseServiceId: insertedServices[2].id,
        addonIds: [insertedAddons[1].id],
        sortOrder: 2,
      },
      {
        title: "Espresso Aura & Gold Foil",
        caption: "Sculpted medium coffin set with warm espresso aura blend and delicate gold leaf.",
        imageUrl: "https://images.unsplash.com/photo-1519014816548-bf5fe059798b?w=800&q=80",
        tags: ["Acrylic", "Nail Art", "Aura"],
        baseServiceId: insertedServices[3].id,
        addonIds: [insertedAddons[4].id],
        sortOrder: 3,
      },
      {
        title: "Cherry Gloss Short Square",
        caption: "High-shine deep cherry classic gel manicure with minimalist accent art.",
        imageUrl: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800&q=80",
        tags: ["Gel", "Short", "Classic"],
        baseServiceId: insertedServices[1].id,
        addonIds: [insertedAddons[3].id],
        sortOrder: 4,
      },
    ]);
  }

  // 7. Welcome Promo Code
  await db
    .insert(promoCodes)
    .values({
      code: "GLOW10",
      description: "10% off your first visit",
      discountType: "PERCENT",
      discountValue: 10,
      minSpendCents: 25000,
      isActive: true,
    })
    .onConflictDoNothing();

  console.log("Seed completed successfully!");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
