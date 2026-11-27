import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addHours, subMinutes } from "date-fns";
import { computeAvailableSlots, isBookingActivelyBlocking } from "../availability";
import { calculateBookingPrice, calculateCancellationLedger, formatZar } from "../pricing";
import { generatePayFastSignature, verifyPayFastItn } from "../payfast";
import { parseWhatsAppWebhookEvents } from "../whatsapp";
import { normalizePhoneToE164 } from "../phone";

describe("Nail Salon Core Engines", () => {
  it("normalizes South African phone numbers to E.164", () => {
    assert.equal(normalizePhoneToE164("082 555 1234"), "+27825551234");
    assert.equal(normalizePhoneToE164("+27 83 444 9876"), "+27834449876");
  });

  it("stacks add-ons, applies loyalty reward over smaller promo, and calculates non-refundable deposit", () => {
    const breakdown = calculateBookingPrice({
      baseServicePriceCents: 38000, // R380
      baseServiceDurationMinutes: 60,
      addons: [{ priceCents: 9000, durationMinutes: 20 }], // +R90, +20m => R470, 80m
      policy: {
        depositType: "PERCENT",
        depositValue: 50,
        nonRefundableAmountCents: 10000, // R100
        loyaltyVisitsRequired: 5,
        loyaltyDiscountPercent: 15,
      },
      promo: { discountType: "PERCENT", discountValue: 10, minSpendCents: 20000 },
      clientCompletedVisits: 4, // 5th visit triggers 15% loyalty discount
    });

    assert.equal(breakdown.subtotalCents, 47000);
    assert.equal(breakdown.totalDurationMinutes, 80);
    assert.equal(breakdown.discountCents, 7050); // 15% of R470
    assert.equal(breakdown.totalCents, 39950);
    assert.equal(breakdown.depositRequiredCents, 19975);
    assert.equal(breakdown.nonRefundableCents, 10000);
    assert.equal(formatZar(breakdown.nonRefundableCents), "R100");
  });

  it("forfeits only the non-refundable portion on no-show when client paid full upfront", () => {
    const ledger = calculateCancellationLedger({
      amountPaidCents: 57000, // R570 paid in full
      nonRefundableCents: 10000, // R100 non-refundable
      isWithinCutoffOrNoShow: true,
    });
    assert.equal(ledger.forfeitedCents, 10000);
    assert.equal(ledger.refundDueCents, 47000); // R470 refund due
  });

  it("enforces lazy 5-hour soft-lock expiry on calendar availability", () => {
    const now = new Date("2026-11-28T07:00:00Z");
    const activeLock = {
      startAt: new Date("2026-11-28T09:00:00Z"),
      bufferEndAt: new Date("2026-11-28T10:15:00Z"),
      status: "PENDING_PAYMENT",
      softLockExpiresAt: addHours(now, 3),
    };
    const expiredLock = {
      ...activeLock,
      softLockExpiresAt: subMinutes(now, 5),
    };

    assert.equal(isBookingActivelyBlocking(activeLock, now), true);
    assert.equal(isBookingActivelyBlocking(expiredLock, now), false);

    const slots = computeAvailableSlots({
      dateYmd: "2026-11-28",
      timezone: "Africa/Johannesburg",
      workingDay: {
        dayOfWeek: 6,
        isOpen: true,
        startTime: "09:00",
        endTime: "13:00",
        breakStart: null,
        breakEnd: null,
      },
      serviceDurationMinutes: 60,
      cleanupBufferMinutes: 15,
      slotIntervalMinutes: 30,
      minLeadTimeMinutes: 0,
      busyIntervals: [{ startAt: activeLock.startAt, endAt: activeLock.bufferEndAt }],
      now: new Date("2026-11-28T05:00:00Z"),
    });

    // 11:00 SAST == 09:00Z should be blocked; 09:00 SAST (07:00Z) should be open
    assert.equal(slots.some((s) => s.label === "09:00"), true);
    assert.equal(slots.some((s) => s.label === "11:00"), false);
  });

  it("verifies PayFast ITN MD5 signature and detects tampered amounts", async () => {
    const fields: Record<string, string> = {
      m_payment_id: "NAILS-TEST1",
      pf_payment_id: "1234567",
      payment_status: "COMPLETE",
      item_name: "BIAB Overlay",
      amount_gross: "190.00",
      custom_str1: "booking-123",
      custom_str3: "DEPOSIT",
      merchant_id: "10000100",
    };
    const signature = generatePayFastSignature(fields, "");
    const valid = await verifyPayFastItn({
      rawFormEntries: [...Object.entries(fields), ["signature", signature]],
      expectedAmountCents: 19000,
      skipRemoteValidate: true,
    });
    assert.equal(valid.valid, true);

    const tampered = await verifyPayFastItn({
      rawFormEntries: [...Object.entries(fields), ["signature", signature]],
      expectedAmountCents: 38000,
      skipRemoteValidate: true,
    });
    assert.equal(tampered.valid, false);
  });

  it("parses WhatsApp Business App Coexistence smb_message_echoes for automatic bot pause", () => {
    const events = parseWhatsAppWebhookEvents({
      entry: [
        {
          changes: [
            {
              field: "smb_message_echoes",
              value: {
                message_echoes: [{ id: "wamid.echo1", to: "27825551234" }],
              },
            },
          ],
        },
      ],
    });
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, "OWNER_COEXISTENCE_ECHO");
    assert.equal(events[0].phoneE164, "+27825551234");
  });
});
