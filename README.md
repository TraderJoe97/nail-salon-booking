# Velvet & Gloss — Nail Salon Booking, WhatsApp Business MCP & Admin PWA

A **100% \$0/month** full-stack nail salon reservation & management platform tailored for **South Africa (ZAR / SAST)**, built with **Next.js App Router, TypeScript, Drizzle ORM (Neon Postgres), PayFast ZAR, Official Meta WhatsApp Cloud API (Business App Coexistence), Gemini AI, and a Dual-Scope Streamable HTTP MCP Server**.

## Key Features Built in Phase 1
- **Public Salon Showcase & Lookbook (`/`)**: Clients browse signature services or tap **"Book This Look"** to pre-select the exact base service + stackable add-ons.
- **Interactive 3-Step Web Booking (`/book`)**: Stackable add-ons (durations & prices sum automatically), real-time open slots respecting working hours, breaks, cleanup buffers, and **lazy 5-hour soft-lock expiry**, plus promo codes (`GLOW10`) and automatic loyalty visit rewards.
- **Guest Payment & Self-Service Portal (`/manage/[token]`)**:
  - **5-hour configurable soft-lock** countdown
  - **PayFast (ZAR)** signed checkout (pay deposit **or** full upfront) with hardened server-side ITN webhook (`/api/webhooks/payfast`) that auto-confirms & hard-locks immediately
  - **Bank Transfer (EFT)** details + Proof-of-Payment upload (via Webapp or directly inside WhatsApp chat) stored in **Cloudinary Free**
- **WhatsApp Cloud API + Business App Coexistence (`/api/webhooks/whatsapp`)**:
  - Hybrid **Gemini 2.5 Flash AI** + deterministic WhatsApp Interactive Buttons/Lists
  - Automatically pauses AI via `smb_message_echoes` whenever the salon owner replies manually on her WhatsApp Business phone app
  - Captures Proof-of-Payment photos sent in WhatsApp chat and attaches them to the active pending booking
- **Dual-Scope Streamable HTTP MCP Server (`/api/mcp`)**:
  - Client-scope booking tools (`list_salon_catalog`, `check_available_slots`, `create_soft_lock_booking`, `get_booking_details`, `reschedule_booking`)
  - Authenticated Admin + WhatsApp tools (`Authorization: Bearer <MCP_ADMIN_API_KEY>`) for managing bookings or replying from Claude / Antigravity
- **Mobile-First Admin PWA (`/admin`)**:
  - Google OAuth allowlisted to the salon owner's email (doubles as Google Calendar sync scope)
  - Pending EFT queue with inline Proof-of-Payment viewer, 1-tap Approve/Decline, 1-tap free `wa.me` reminder links, no-show non-refundable/overpayment refund calculation, and revenue KPIs

## Quick Start (Local Demo Mode — Zero Credentials Needed)
1. Ensure **Node.js 20+** is installed (`node -v`).
2. Install dependencies & run the dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Open:
   - Public Site & Lookbook: `http://localhost:3000`
   - Booking Flow: `http://localhost:3000/book`
   - Admin PWA (Demo Mode): `http://localhost:3000/admin`
4. Run core engine tests & typecheck:
   ```bash
   npm run typecheck
   npm run test:core
   ```

## Connecting Real \$0 Services (Production on Vercel)
1. Copy `.env.example` to `.env.local` and fill in your keys:
   - **Neon Free Postgres**: create a DB at [neon.tech](https://neon.tech), paste `DATABASE_URL`, then run:
     ```bash
     npm run db:push
     npm run db:seed
     ```
   - **Cloudinary Free**: add `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   - **PayFast (ZAR)**: start with sandbox credentials (`PAYFAST_SANDBOX="true"`), then switch to live merchant keys.
   - **Meta WhatsApp Cloud API (Coexistence)**: point your Meta App webhook to `https://<your-vercel-app>/api/webhooks/whatsapp` and subscribe to `messages` + `smb_message_echoes`.
   - **Google OAuth + Calendar**: create a Google Cloud OAuth client, set `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `ADMIN_ALLOWLIST_EMAILS`.
   - **Free 30-min Soft-Lock Expiry Sweep**: add `APP_URL` and `CRON_SECRET` secrets in GitHub Actions to enable `.github/workflows/expire-soft-locks.yml`.
