import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const depositTypeEnum = pgEnum("deposit_type", ["PERCENT", "FLAT"]);
export const discountTypeEnum = pgEnum("discount_type", ["PERCENT", "FLAT"]);
export const bookingStatusEnum = pgEnum("booking_status", [
  "PENDING_PAYMENT",
  "PENDING_APPROVAL",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "DECLINED",
  "NO_SHOW",
  "EXPIRED",
]);
export const bookingSourceEnum = pgEnum("booking_source", [
  "WEB",
  "WHATSAPP",
  "ADMIN",
]);
export const paymentMethodEnum = pgEnum("payment_method", [
  "PAYFAST",
  "EFT",
  "CASH_AT_SALON",
]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "PENDING",
  "PROOF_UPLOADED",
  "COMPLETE",
  "FAILED",
  "DECLINED",
  "REFUNDED",
]);

/**
 * Single-row salon configuration table (editable from Admin Dashboard).
 */
export const salonSettings = pgTable("salon_settings", {
  id: integer("id").primaryKey().default(1),
  salonName: text("salon_name").notNull().default("Velvet & Gloss Nail Studio"),
  tagline: text("tagline")
    .notNull()
    .default("Bespoke gel, BIAB & sculpted nail artistry"),
  timezone: text("timezone").notNull().default("Africa/Johannesburg"),
  currency: text("currency").notNull().default("ZAR"),
  address: text("address").notNull().default("Sandton, Johannesburg"),
  whatsappPhoneE164: text("whatsapp_phone_e164").notNull().default("+27820000000"),
  instagramHandle: text("instagram_handle").default("@velvetandgloss.nails"),

  // Core scheduling & policy rules
  softLockHours: integer("soft_lock_hours").notNull().default(5),
  cleanupBufferMinutes: integer("cleanup_buffer_minutes").notNull().default(15),
  slotIntervalMinutes: integer("slot_interval_minutes").notNull().default(30),
  minLeadTimeMinutes: integer("min_lead_time_minutes").notNull().default(60),
  maxAdvanceBookingDays: integer("max_advance_booking_days").notNull().default(60),
  rescheduleCutoffHours: integer("reschedule_cutoff_hours").notNull().default(24),
  maxSelfReschedules: integer("max_self_reschedules").notNull().default(1),

  // Deposit & No-Show rules (all monetary amounts in cents: R150.00 = 15000)
  depositType: depositTypeEnum("deposit_type").notNull().default("PERCENT"),
  depositValue: integer("deposit_value").notNull().default(50), // 50% or cents if FLAT
  nonRefundableAmountCents: integer("non_refundable_amount_cents")
    .notNull()
    .default(10000), // R100.00 non-refundable no-show / late-cancel fee

  // EFT Bank Transfer instructions shown to clients
  eftBankName: text("eft_bank_name").notNull().default("FNB / First National Bank"),
  eftAccountHolder: text("eft_account_holder")
    .notNull()
    .default("Velvet & Gloss Studio"),
  eftAccountNumber: text("eft_account_number").notNull().default("62000000000"),
  eftBranchCode: text("eft_branch_code").notNull().default("250655"),
  eftReferencePrefix: text("eft_reference_prefix").notNull().default("NAILS-"),

  // Loyalty & WhatsApp Coexistence
  loyaltyVisitsRequired: integer("loyalty_visits_required").notNull().default(5),
  loyaltyDiscountPercent: integer("loyalty_discount_percent").notNull().default(15),
  whatsappCoexistencePauseMinutes: integer("whatsapp_coexistence_pause_minutes")
    .notNull()
    .default(120),

  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Staff table: seeded with 1 solo owner now, ready for multi-technician expansion.
 */
export const staff = pgTable("staff", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: text("role").notNull().default("OWNER"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  isActive: boolean("is_active").notNull().default(true),
  googleCalendarId: text("google_calendar_id").default("primary"),
  googleRefreshToken: text("google_refresh_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Weekly recurring working hours per staff member (0=Sunday .. 6=Saturday).
 */
export const workingHours = pgTable(
  "working_hours",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week").notNull(), // 0..6
    isOpen: boolean("is_open").notNull().default(true),
    startTime: text("start_time").notNull().default("09:00"), // HH:mm in salon TZ
    endTime: text("end_time").notNull().default("17:30"),
    breakStart: text("break_start"), // optional e.g. "13:00"
    breakEnd: text("break_end"), // optional e.g. "13:30"
  },
  (table) => [uniqueIndex("working_hours_staff_day_idx").on(table.staffId, table.dayOfWeek)]
);

/**
 * Ad-hoc blocked time ranges (holidays, lunch, personal errands, synced Google Calendar busy blocks).
 */
export const blockedSlots = pgTable(
  "blocked_slots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    reason: text("reason").notNull().default("Blocked"),
    source: text("source").notNull().default("ADMIN"), // ADMIN | GOOGLE_CALENDAR
    externalEventId: text("external_event_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("blocked_slots_staff_time_idx").on(table.staffId, table.startAt, table.endAt)]
);

/**
 * Base nail services.
 */
export const services = pgTable("services", {
  id: uuid("id").defaultRandom().primaryKey(),
  staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  category: text("category").notNull(), // e.g. "Gel & BIAB", "Acrylic & Extensions", "Pedicure"
  description: text("description").notNull().default(""),
  durationMinutes: integer("duration_minutes").notNull(),
  priceCents: integer("price_cents").notNull(),
  imageUrl: text("image_url"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Stackable add-ons (soak-off removal, French tips, chrome, 3D nail art, repair).
 */
export const serviceAddons = pgTable("service_addons", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  durationMinutes: integer("duration_minutes").notNull(),
  priceCents: integer("price_cents").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

/**
 * Public portfolio / lookbook items linked to a base service + suggested add-ons ("Book this look").
 */
export const lookbookItems = pgTable("lookbook_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  caption: text("caption").notNull().default(""),
  imageUrl: text("image_url").notNull(),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  baseServiceId: uuid("base_service_id").references(() => services.id, {
    onDelete: "set null",
  }),
  addonIds: jsonb("addon_ids").$type<string[]>().notNull().default([]),
  isFeatured: boolean("is_featured").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Unified client profile matched across WhatsApp & Web by normalized E.164 phone number.
 */
export const clients = pgTable(
  "clients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phoneE164: text("phone_e164").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    preferredShape: text("preferred_shape"), // Almond, Coffin, Square, Stiletto
    preferredLength: text("preferred_length"), // Short, Medium, Long
    allergies: text("allergies"),
    nailNotes: text("nail_notes"), // gel brands, favourite shades, cuticle sensitivity
    noShowCount: integer("no_show_count").notNull().default(0),
    completedVisits: integer("completed_visits").notNull().default(0),
    creditBalanceCents: integer("credit_balance_cents").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("clients_phone_e164_idx").on(table.phoneE164)]
);

/**
 * Promo codes & loyalty milestone discounts.
 */
export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(),
    description: text("description").notNull().default(""),
    discountType: discountTypeEnum("discount_type").notNull().default("PERCENT"),
    discountValue: integer("discount_value").notNull(), // percent (0..100) or cents
    minSpendCents: integer("min_spend_cents").notNull().default(0),
    maxUses: integer("max_uses"),
    currentUses: integer("current_uses").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("promo_codes_code_idx").on(table.code)]
);

/**
 * Core Bookings table with 5-hour soft-lock expiry, deposit/refund ledger, and secure manage token.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceCode: text("reference_code").notNull().unique(), // e.g. NAILS-8F4K2
    manageToken: text("manage_token").notNull().unique(), // secure guest portal URL token
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    promoCodeId: uuid("promo_code_id").references(() => promoCodes.id, {
      onDelete: "set null",
    }),

    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    bufferEndAt: timestamp("buffer_end_at", { withTimezone: true }).notNull(),

    status: bookingStatusEnum("status").notNull().default("PENDING_PAYMENT"),
    source: bookingSourceEnum("source").notNull().default("WEB"),
    softLockExpiresAt: timestamp("soft_lock_expires_at", { withTimezone: true }),

    // Money ledger (all in ZAR cents)
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    depositRequiredCents: integer("deposit_required_cents").notNull(),
    nonRefundableCents: integer("non_refundable_cents").notNull(),
    amountPaidCents: integer("amount_paid_cents").notNull().default(0),
    refundDueCents: integer("refund_due_cents").notNull().default(0),
    refundSettledAt: timestamp("refund_settled_at", { withTimezone: true }),

    rescheduleCount: integer("reschedule_count").notNull().default(0),
    clientNotes: text("client_notes"),
    adminNotes: text("admin_notes"),
    inspoPhotoUrl: text("inspo_photo_url"),
    googleEventId: text("google_event_id"),

    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("bookings_staff_time_idx").on(table.staffId, table.startAt, table.bufferEndAt),
    index("bookings_status_lock_idx").on(table.status, table.softLockExpiresAt),
  ]
);

/**
 * Join table capturing exact add-on price & duration snapshot at booking time.
 */
export const bookingAddons = pgTable("booking_addons", {
  id: uuid("id").defaultRandom().primaryKey(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  addonId: uuid("addon_id")
    .notNull()
    .references(() => serviceAddons.id, { onDelete: "restrict" }),
  addonName: text("addon_name").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  priceCents: integer("price_cents").notNull(),
});

/**
 * Payment transactions (PayFast ITN, EFT Proof-of-Payment, or Balance Paid at Salon).
 */
export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    paymentReference: text("payment_reference").notNull().unique(),
    method: paymentMethodEnum("method").notNull(),
    status: paymentStatusEnum("status").notNull().default("PENDING"),
    amountCents: integer("amount_cents").notNull(),
    isFullPaymentIntent: boolean("is_full_payment_intent").notNull().default(false),
    payfastPaymentId: text("payfast_payment_id").unique(),
    popImageUrl: text("pop_image_url"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    rawPayload: jsonb("raw_payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("payment_transactions_booking_idx").on(table.bookingId)]
);

/**
 * WhatsApp conversation state + Business App Coexistence auto-pause tracker.
 */
export const whatsappThreads = pgTable(
  "whatsapp_threads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phoneE164: text("phone_e164").notNull(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    lastClientMessageAt: timestamp("last_client_message_at", { withTimezone: true }),
    botPausedUntil: timestamp("bot_paused_until", { withTimezone: true }),
    pauseReason: text("pause_reason"), // OWNER_COEXISTENCE_REPLY | MANUAL_ADMIN_PAUSE
    conversationState: jsonb("conversation_state")
      .$type<{
        draftServiceId?: string;
        draftAddonIds?: string[];
        draftDate?: string;
        draftStartIso?: string;
        pendingBookingId?: string;
        recentMessages?: Array<{ role: "user" | "model"; text: string; at: string }>;
      }>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("whatsapp_threads_phone_idx").on(table.phoneE164)]
);

/**
 * Web Push VAPID subscriptions for Admin PWA alerts.
 */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  staffId: uuid("staff_id")
    .notNull()
    .references(() => staff.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
