import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import { formatInTimeZone } from "date-fns-tz";
import {
  getSalonCatalog,
  getAvailableSlotsForDate,
  createSoftLockBooking,
  attachEftProofOfPayment,
  findLatestPendingBookingByPhone,
  getWhatsAppThreadState,
  touchWhatsAppClientActivity,
  pauseWhatsAppBotForOwnerTakeover,
} from "./booking-service";
import {
  downloadWhatsAppMedia,
  sendWhatsAppButtons,
  sendWhatsAppList,
  sendWhatsAppText,
  type ParsedWhatsAppEvent,
} from "./whatsapp";
import { uploadImageToCloudinary } from "./cloudinary";
import { formatZar } from "./pricing";

/**
 * Hybrid Official WhatsApp Cloud API Agent:
 * 1. Respects WhatsApp Business App Coexistence: if the owner replies from her phone,
 *    `smb_message_echoes` pauses the AI automatically so it never talks over her.
 * 2. Captures EFT Proof-of-Payment images sent directly in WhatsApp chat and attaches
 *    them to the client's active pending booking for 1-tap Admin approval.
 * 3. Deterministic Interactive Buttons/Lists for exact service & slot selection.
 * 4. Free-tier Gemini 2.5 Flash AI with structured booking tools (mirroring our MCP tools)
 *    for natural conversational Q&A and slot lookup in any language the client uses.
 */

const geminiBookingTools: FunctionDeclaration[] = [
  {
    name: "list_salon_catalog",
    description: "Get the nail salon's services, add-ons, ZAR prices, durations, and deposit/cancellation policy.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "check_available_slots",
    description: "Check real-time open appointment times on a specific date (YYYY-MM-DD) for a service.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        dateYmd: { type: Type.STRING, description: "Date in YYYY-MM-DD format" },
        serviceId: { type: Type.STRING, description: "Service UUID from list_salon_catalog" },
        addonIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Optional add-on UUIDs",
        },
      },
      required: ["dateYmd", "serviceId"],
    },
  },
  {
    name: "create_soft_lock_booking",
    description:
      "Create a 5-hour soft-locked booking once the client confirms service, date/time, and their name.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        serviceId: { type: Type.STRING },
        addonIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        startIso: { type: Type.STRING, description: "Exact startIso from check_available_slots" },
        clientName: { type: Type.STRING },
        promoCode: { type: Type.STRING },
        clientNotes: { type: Type.STRING },
      },
      required: ["serviceId", "startIso", "clientName"],
    },
  },
];

export async function handleWhatsAppEvent(event: ParsedWhatsAppEvent): Promise<{
  action: string;
}> {
  // 1. Coexistence Echo -> Owner manually replied from WhatsApp Business App!
  if (event.kind === "OWNER_COEXISTENCE_ECHO") {
    await pauseWhatsAppBotForOwnerTakeover(event.phoneE164);
    return { action: "PAUSED_FOR_OWNER_COEXISTENCE" };
  }

  // Record inbound client activity (opens/refreshes Meta's FREE 24h service window)
  await touchWhatsAppClientActivity(event.phoneE164);

  // Check if owner recently took over manually on her phone
  const thread = await getWhatsAppThreadState(event.phoneE164);
  if (thread.isBotPaused) {
    return { action: "SKIPPED_BOT_PAUSED_BY_OWNER" };
  }

  const catalog = await getSalonCatalog();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  // 2. Media upload handling: if client has an active pending booking, treat image/doc as EFT Proof of Payment!
  if (event.mediaId && (event.mediaType === "image" || event.mediaType === "document")) {
    const pendingBooking = await findLatestPendingBookingByPhone(event.phoneE164);
    if (pendingBooking) {
      const downloaded = await downloadWhatsAppMedia(event.mediaId);
      let popUrl = `${appUrl}/manage/${pendingBooking.manageToken}`;
      if (downloaded) {
        const dataUri = `data:${downloaded.mimeType};base64,${downloaded.buffer.toString("base64")}`;
        const uploaded = await uploadImageToCloudinary({
          fileDataUri: dataUri,
          folder: "nail-salon/pop",
          publicIdPrefix: pendingBooking.referenceCode,
        });
        popUrl = uploaded.secureUrl;
      }

      await attachEftProofOfPayment({
        bookingId: pendingBooking.id,
        popImageUrl: popUrl,
      });

      await sendWhatsAppText(
        event.phoneE164,
        `Thank you! We received your Proof of Payment for booking *${pendingBooking.referenceCode}* (${pendingBooking.service.name}).\n\nOur nail tech will verify it shortly and send your confirmation here. You can also check status anytime: ${appUrl}/manage/${pendingBooking.manageToken}`
      );
      return { action: "ATTACHED_WHATSAPP_POP" };
    }

    // No pending booking -> likely a nail inspo photo! Invite them to pick a service or wait for owner
    await sendWhatsAppButtons({
      toE164: event.phoneE164,
      body: `Love that inspo! ✨ Would you like to browse our services and book a slot now, or wait for our nail tech to reply directly with a custom nail art quote?`,
      buttons: [
        { id: "MENU_SERVICES", title: "Browse Services" },
        { id: "WAIT_FOR_OWNER", title: "Ask Nail Tech" },
      ],
    });
    return { action: "INSPO_PHOTO_PROMPTED" };
  }

  // 3. Deterministic Interactive Button / List Callbacks (Zero hallucination!)
  if (event.interactiveId) {
    if (event.interactiveId === "MENU_SERVICES") {
      await sendWhatsAppList({
        toE164: event.phoneE164,
        header: catalog.settings.salonName,
        body: "Choose your base nail service below (you can add soak-off, French tips, or nail art next):",
        buttonLabel: "View Services",
        sections: [
          {
            title: "Nail Services",
            rows: catalog.services.slice(0, 10).map((s) => ({
              id: `SVC:${s.id}`,
              title: s.name.slice(0, 24),
              description: `${formatZar(s.priceCents)} • ${s.durationMinutes} min`,
            })),
          },
        ],
      });
      return { action: "SENT_SERVICE_LIST" };
    }

    if (event.interactiveId === "WAIT_FOR_OWNER") {
      await pauseWhatsAppBotForOwnerTakeover(event.phoneE164);
      await sendWhatsAppText(
        event.phoneE164,
        `No problem! I've paused the automated assistant so our nail tech can reply to you directly on WhatsApp as soon as she's free between clients. 💅`
      );
      return { action: "HANDED_OFF_TO_OWNER" };
    }

    if (event.interactiveId.startsWith("SVC:")) {
      const serviceId = event.interactiveId.slice(4);
      const service = catalog.services.find((s) => s.id === serviceId);
      if (service) {
        const tomorrowYmd = formatInTimeZone(
          new Date(Date.now() + 24 * 60 * 60 * 1000),
          catalog.settings.timezone,
          "yyyy-MM-dd"
        );
        const avail = await getAvailableSlotsForDate({ dateYmd: tomorrowYmd, serviceId });
        if (avail.slots.length > 0) {
          await sendWhatsAppList({
            toE164: event.phoneE164,
            header: service.name.slice(0, 60),
            body: `${formatZar(service.priceCents)} (${service.durationMinutes} min). Pick an open slot for tomorrow (${tomorrowYmd}), or reply with any other date you prefer!`,
            buttonLabel: "Pick Time Slot",
            sections: [
              {
                title: `Open on ${tomorrowYmd}`,
                rows: avail.slots.slice(0, 10).map((slot) => ({
                  id: `BOOK:${service.id}|${slot.startIso}`,
                  title: `${tomorrowYmd} at ${slot.label}`,
                  description: `5h soft-lock until deposit paid`,
                })),
              },
            ],
          });
          return { action: "SENT_SLOT_PICKER" };
        }
      }
    }

    if (event.interactiveId.startsWith("BOOK:")) {
      const [serviceId, startIso] = event.interactiveId.slice(5).split("|");
      if (serviceId && startIso) {
        const { booking, pricing } = await createSoftLockBooking({
          serviceId,
          startIso,
          clientName: event.contactName || "WhatsApp Client",
          clientPhone: event.phoneE164,
          source: "WHATSAPP",
        });
        await touchWhatsAppClientActivity(event.phoneE164, booking.id);

        const localTime = formatInTimeZone(
          new Date(booking.startAt),
          catalog.settings.timezone,
          "EEE d MMM 'at' HH:mm"
        );

        await sendWhatsAppText(
          event.phoneE164,
          `✨ Slot soft-locked for *${catalog.settings.softLockHours} hours*!\n\n` +
            `*Ref:* ${booking.referenceCode}\n` +
            `*Service:* ${booking.service.name}\n` +
            `*When:* ${localTime}\n` +
            `*Total:* ${formatZar(pricing.totalCents)} | *Deposit:* ${formatZar(pricing.depositRequiredCents)}\n` +
            `_(Non-refundable no-show fee: ${formatZar(pricing.nonRefundableCents)})_\n\n` +
            `To hard-lock your booking:\n` +
            `1️⃣ *Instant PayFast:* ${appUrl}/manage/${booking.manageToken}\n` +
            `2️⃣ *EFT Bank Transfer:* ${catalog.settings.eftBankName}, Acc ${catalog.settings.eftAccountNumber} (Ref: ${booking.referenceCode}) — then reply right here with your Proof of Payment screenshot!`
        );
        return { action: "CREATED_BOOKING_FROM_BUTTON" };
      }
    }
  }

  // 4. Hybrid Gemini AI Assistant (Free Tier) with MCP-aligned booking tool calling
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // Graceful deterministic menu fallback when GEMINI_API_KEY is not configured yet
    await sendWhatsAppButtons({
      toE164: event.phoneE164,
      body: `Hi ${event.contactName ?? "there"}! Welcome to *${catalog.settings.salonName}* 💅\nBook online anytime at ${appUrl}/book or tap below to book right here on WhatsApp:`,
      buttons: [
        { id: "MENU_SERVICES", title: "Book Appointment" },
        { id: "WAIT_FOR_OWNER", title: "Chat With Tech" },
      ],
    });
    return { action: "FALLBACK_WELCOME_BUTTONS" };
  }

  const ai = new GoogleGenAI({ apiKey });
  const todayYmd = formatInTimeZone(new Date(), catalog.settings.timezone, "yyyy-MM-dd");
  const systemInstruction = `You are the warm, concise WhatsApp booking assistant for ${catalog.settings.salonName} (${catalog.settings.address}, South Africa, ZAR currency).
Today's date is ${todayYmd} (${catalog.settings.timezone}).
Rules:
- Reply in whatever language the client uses (default English).
- Always use tools to look up real services, prices, and open time slots — NEVER invent availability or prices.
- Bookings hold a ${catalog.settings.softLockHours}-hour soft-lock until the client pays via PayFast or sends EFT Proof-of-Payment right here in WhatsApp.
- Non-refundable no-show/late-cancel fee is ${formatZar(catalog.settings.nonRefundableAmountCents)}; reschedules are allowed up to ${catalog.settings.rescheduleCutoffHours}h before.
- Keep WhatsApp replies short, friendly, and easy to read on a phone.`;

  const userPrompt = `Client name: ${event.contactName ?? "Unknown"} | Phone: ${event.phoneE164}\nClient says: ${event.text ?? "Hi"}`;

  let response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    config: {
      systemInstruction,
      tools: [{ functionDeclarations: geminiBookingTools }],
    },
  });

  // Execute up to 3 tool call turns cleanly
  const conversation: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [
    { role: "user", parts: [{ text: userPrompt }] },
  ];

  for (let step = 0; step < 3; step++) {
    const calls = response.functionCalls;
    if (!calls || calls.length === 0) break;

    const modelParts = calls.map((c) => ({ functionCall: c }));
    conversation.push({ role: "model", parts: modelParts });

    const responseParts: Array<Record<string, unknown>> = [];
    for (const call of calls) {
      let toolResult: unknown;
      try {
        const args = (call.args ?? {}) as Record<string, unknown>;
        if (call.name === "list_salon_catalog") {
          toolResult = await getSalonCatalog();
        } else if (call.name === "check_available_slots") {
          toolResult = await getAvailableSlotsForDate({
            dateYmd: String(args.dateYmd),
            serviceId: String(args.serviceId),
            addonIds: Array.isArray(args.addonIds) ? args.addonIds.map(String) : undefined,
          });
        } else if (call.name === "create_soft_lock_booking") {
          const created = await createSoftLockBooking({
            serviceId: String(args.serviceId),
            addonIds: Array.isArray(args.addonIds) ? args.addonIds.map(String) : undefined,
            startIso: String(args.startIso),
            clientName: String(args.clientName || event.contactName || "WhatsApp Client"),
            clientPhone: event.phoneE164,
            promoCode: args.promoCode ? String(args.promoCode) : undefined,
            clientNotes: args.clientNotes ? String(args.clientNotes) : undefined,
            source: "WHATSAPP",
          });
          await touchWhatsAppClientActivity(event.phoneE164, created.booking.id);
          toolResult = {
            ...created.booking,
            manageAndPayUrl: `${appUrl}/manage/${created.booking.manageToken}`,
            eftDetails: {
              bank: catalog.settings.eftBankName,
              accountHolder: catalog.settings.eftAccountHolder,
              accountNumber: catalog.settings.eftAccountNumber,
              branchCode: catalog.settings.eftBranchCode,
              reference: created.booking.referenceCode,
            },
          };
        } else {
          toolResult = { error: `Unknown tool: ${call.name}` };
        }
      } catch (err) {
        toolResult = { error: err instanceof Error ? err.message : "Tool execution failed" };
      }

      responseParts.push({
        functionResponse: {
          name: call.name,
          response: { result: toolResult },
        },
      });
    }

    conversation.push({ role: "user", parts: responseParts });
    response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      contents: conversation as never,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: geminiBookingTools }],
      },
    });
  }

  const finalReply =
    response.text?.trim() ||
    `Hi! Tap below to view our nail menu or book online at ${appUrl}/book 💅`;

  await sendWhatsAppText(event.phoneE164, finalReply);
  return { action: "REPLIED_WITH_GEMINI_AGENT" };
}
