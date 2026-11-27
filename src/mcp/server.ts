import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  getSalonCatalog,
  getAvailableSlotsForDate,
  createSoftLockBooking,
  getBookingByToken,
  rescheduleBookingByToken,
  approveOrDeclineBooking,
  getAdminDashboardSummary,
} from "@/lib/booking-service";
import { formatZar } from "@/lib/pricing";
import { sendWhatsAppText, sendWhatsAppButtons } from "@/lib/whatsapp";

/**
 * Dual-Scope Salon & WhatsApp Business MCP Server:
 * - scope = "client": Safe booking tools invoked by our WhatsApp Gemini AI agent
 *   (list_salon_catalog, check_available_slots, create_soft_lock_booking,
 *    get_booking_details, reschedule_booking).
 * - scope = "admin": Includes authenticated owner management + WhatsApp Cloud API tools
 *   (admin_get_dashboard_summary, admin_approve_or_decline_booking,
 *    whatsapp_send_message, whatsapp_send_buttons) for external MCP clients (Claude / Antigravity).
 */
export function createSalonMcpServer(scope: "client" | "admin"): McpServer {
  const server = new McpServer({
    name: "nail-salon-whatsapp-mcp",
    version: "1.0.0",
  });

  // --------------------------------------------------------------------------
  // CLIENT BOOKING TOOLS (Always registered)
  // --------------------------------------------------------------------------

  server.tool(
    "list_salon_catalog",
    "Lists active nail services, stackable add-ons, pricing in ZAR, durations, EFT bank details, and booking deposit/cancellation policies.",
    {},
    async () => {
      const catalog = await getSalonCatalog();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                salonName: catalog.settings.salonName,
                address: catalog.settings.address,
                timezone: catalog.settings.timezone,
                policy: {
                  softLockHours: catalog.settings.softLockHours,
                  depositRule:
                    catalog.settings.depositType === "PERCENT"
                      ? `${catalog.settings.depositValue}% deposit (or pay full upfront)`
                      : `${formatZar(catalog.settings.depositValue)} flat deposit`,
                  nonRefundableNoShowFee: formatZar(
                    catalog.settings.nonRefundableAmountCents
                  ),
                  rescheduleCutoffHours: catalog.settings.rescheduleCutoffHours,
                },
                services: catalog.services.map((s) => ({
                  id: s.id,
                  name: s.name,
                  category: s.category,
                  durationMinutes: s.durationMinutes,
                  priceFormatted: formatZar(s.priceCents),
                  priceCents: s.priceCents,
                })),
                addons: catalog.addons.map((a) => ({
                  id: a.id,
                  name: a.name,
                  durationMinutes: a.durationMinutes,
                  priceFormatted: formatZar(a.priceCents),
                  priceCents: a.priceCents,
                })),
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "check_available_slots",
    "Checks real-time open appointment start times for a YYYY-MM-DD date, respecting working hours, cleanup buffers, and active 5-hour soft-locks.",
    {
      dateYmd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
      serviceId: z.string().min(1),
      addonIds: z.array(z.string()).optional(),
    },
    async ({ dateYmd, serviceId, addonIds }) => {
      const result = await getAvailableSlotsForDate({ dateYmd, serviceId, addonIds });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "create_soft_lock_booking",
    "Creates a new nail appointment with a configurable 5-hour soft-lock pending PayFast or EFT Proof-of-Payment. Returns the booking reference, deposit amount, and secure manage/payment link.",
    {
      serviceId: z.string().min(1),
      addonIds: z.array(z.string()).optional(),
      startIso: z.string().min(1),
      clientName: z.string().min(2),
      clientPhone: z.string().min(8),
      clientEmail: z.string().email().optional(),
      promoCode: z.string().optional(),
      clientNotes: z.string().optional(),
      source: z.enum(["WEB", "WHATSAPP", "ADMIN"]).optional(),
    },
    async (args) => {
      const { booking, pricing } = await createSoftLockBooking({
        ...args,
        source: args.source ?? "WHATSAPP",
      });
      const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
        /\/$/,
        ""
      );
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                bookingId: booking.id,
                referenceCode: booking.referenceCode,
                status: booking.status,
                softLockExpiresAt: booking.softLockExpiresAt,
                totalFormatted: formatZar(pricing.totalCents),
                depositRequiredFormatted: formatZar(pricing.depositRequiredCents),
                nonRefundableNoShowFee: formatZar(pricing.nonRefundableCents),
                manageAndPayUrl: `${appUrl}/manage/${booking.manageToken}`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "get_booking_details",
    "Looks up a booking's status, payment summary, and soft-lock countdown by its manage token or reference code.",
    {
      tokenOrReference: z.string().min(3),
    },
    async ({ tokenOrReference }) => {
      const booking = await getBookingByToken(tokenOrReference);
      return {
        content: [
          {
            type: "text",
            text: booking
              ? JSON.stringify(booking, null, 2)
              : JSON.stringify({ error: "Booking not found" }),
          },
        ],
      };
    }
  );

  server.tool(
    "reschedule_booking",
    "Reschedules an existing booking to a new start time (enforces the 24h cutoff and max 1 self-reschedule policy for confirmed bookings).",
    {
      manageToken: z.string().min(3),
      newStartIso: z.string().min(1),
    },
    async ({ manageToken, newStartIso }) => {
      const updated = await rescheduleBookingByToken({ manageToken, newStartIso });
      return {
        content: [{ type: "text", text: JSON.stringify(updated, null, 2) }],
      };
    }
  );

  // --------------------------------------------------------------------------
  // AUTHENTICATED ADMIN + WHATSAPP BUSINESS TOOLS
  // --------------------------------------------------------------------------
  if (scope === "admin") {
    server.tool(
      "admin_get_dashboard_summary",
      "Returns pending approvals (with EFT Proof-of-Payment URLs), upcoming confirmed bookings, revenue collected, balances due, and refunds due.",
      {},
      async () => {
        const summary = await getAdminDashboardSummary();
        return {
          content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
        };
      }
    );

    server.tool(
      "admin_approve_or_decline_booking",
      "Approves (hard-locks) or declines a pending EFT booking and optionally notifies the client on WhatsApp if within the free 24h window.",
      {
        bookingId: z.string().min(1),
        decision: z.enum(["APPROVE", "DECLINE"]),
        approvedAmountCents: z.number().int().nonnegative().optional(),
        adminNotes: z.string().optional(),
        notifyWhatsApp: z.boolean().optional(),
      },
      async ({ bookingId, decision, approvedAmountCents, adminNotes, notifyWhatsApp }) => {
        const updated = await approveOrDeclineBooking({
          bookingId,
          decision,
          approvedAmountCents,
          adminNotes,
        });
        if (notifyWhatsApp && updated.client.phoneE164) {
          const msg =
            decision === "APPROVE"
              ? `Great news ${updated.client.name}! Your payment has been verified and your booking (${updated.referenceCode}) for ${updated.service.name} is now CONFIRMED.`
              : `Hi ${updated.client.name}, your pending booking (${updated.referenceCode}) could not be approved. Please reply here if you'd like to pick a new slot.`;
          await sendWhatsAppText(updated.client.phoneE164, msg).catch(() => null);
        }
        return {
          content: [{ type: "text", text: JSON.stringify(updated, null, 2) }],
        };
      }
    );

    server.tool(
      "whatsapp_send_message",
      "Sends a free WhatsApp Cloud API text message to a client inside their active 24h service window.",
      {
        phoneE164: z.string().min(8),
        message: z.string().min(1).max(4096),
      },
      async ({ phoneE164, message }) => {
        const res = await sendWhatsAppText(phoneE164, message);
        return {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        };
      }
    );

    server.tool(
      "whatsapp_send_buttons",
      "Sends a native WhatsApp interactive reply-button message (up to 3 buttons) to a client.",
      {
        phoneE164: z.string().min(8),
        body: z.string().min(1).max(1024),
        buttons: z
          .array(z.object({ id: z.string().min(1), title: z.string().min(1).max(20) }))
          .min(1)
          .max(3),
      },
      async ({ phoneE164, body, buttons }) => {
        const res = await sendWhatsAppButtons({ toE164: phoneE164, body, buttons });
        return {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        };
      }
    );
  }

  return server;
}
