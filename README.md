# Jersey Store

Gen Z e-commerce for **football & cricket jerseys** — Fan Edition, Master Copy, and Custom Build kits. Immersive hang-rack homepage (Yeezy/Corteiz energy), full auth, cart, checkout, admin.

## Tech stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS v4
- Framer Motion (hero / rack motion)
- Auth.js (credentials + Google when keys set)
- Prisma + SQLite (local) → switch to PostgreSQL for production
- Zustand cart / wishlist
- Razorpay Checkout + Stripe Checkout, with refunds (Demo pay when `DEMO_MODE` is on and no keys are set)
- Resend (reset codes, order confirmation, shipping emails) / GA4 / Meta Pixel hooks via env

## Quick start

```bash
npm install
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Demo logins

| Role        | Email                   | Password   | Portal        |
|-------------|-------------------------|------------|---------------|
| Super Admin | super@jerseystore.com   | jersey123  | `/staff`      |
| Admin       | admin@jerseystore.com   | jersey123  | `/staff`      |
| Customer    | fan@jerseystore.com     | jersey123  | `/login`      |

Staff portal: [http://localhost:3000/staff](http://localhost:3000/staff) — pick **Admin** or **Super Admin**, then sign in.

## Environment

Copy `.env.example` → `.env`. Important vars:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | `file:./dev.db` locally, or Postgres URL in prod |
| `AUTH_SECRET` | Required for sessions |
| `DEMO_MODE` | `true` for a test store only: Demo pay, on-screen reset codes, demo login hints. **Remove before going live** |
| `AUTH_GOOGLE_CLIENT_ID/SECRET` | Optional Google OAuth |
| `RAZORPAY_*` / `STRIPE_*` | Payments. A method appears at checkout once its keys are set. Webhooks: `/api/payments/razorpay/webhook`, `/api/payments/stripe/webhook` |
| `RESEND_API_KEY` / `EMAIL_FROM` | Password reset and order emails |
| `SUPPORT_EMAIL` | Receives contact form messages (also saved under Admin → Messages) |
| `NEXT_PUBLIC_GA_ID` / `NEXT_PUBLIC_META_PIXEL_ID` | Analytics |

### Before going live

1. Remove `DEMO_MODE`
2. Change the seeded staff passwords (Super Admin → Users) and set a fresh `AUTH_SECRET`
3. Add payment and Resend keys, and point `AUTH_URL` at the live address
4. Replace the placeholder GSTIN and warehouse address in the invoice (`src/components/admin-panel.tsx`)

### Production Postgres

1. Change `provider = "postgresql"` in `prisma/schema.prisma`
2. Set `DATABASE_URL` to Neon/Supabase
3. Run `npx prisma migrate dev`

## Features

- Immersive homepage: floating jersey rack, lime brand pill, Enter Drop CTA
- Shop filters, search, PDP + Product JSON-LD
- Custom builder (name / number / patches + live preview)
- Cart, wishlist, checkout (demo / Razorpay / Stripe)
- Account orders & addresses
- Admin stock + order status / tracking
- Trust pages: shipping, returns, size guide, contact, FAQ
- SEO: metadata, sitemap, robots

## Logo TODO

Search for `TODO: swap` / `TODO: replace` — brand mark is a lime pill labeled **Jersey Store**. Drop your logo into `public/` and update `ImmersiveNav` + metadata icons.

## Scripts

- `npm run dev` — development
- `npm run db:setup` — push schema + seed 26 products (erases existing data)
- `npm run build` / `npm start` — production
