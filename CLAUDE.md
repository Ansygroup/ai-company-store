# CLAUDE.md — ai-company-store

Sell turnkey AI-native companies: landing page → Stripe checkout → OpenCompany delivery.
Packages (one-time): `starter-agent` $490 · `growth-squad` $1,490 · `full-company-os` $3,990.
Stripe account: **Operator Signal**.

**Status: LIVE/SELLING** via 7-day demo + Gumroad fallback.
Open blockers: real `STRIPE_SECRET_KEY` (per-package links), webhook fulfillment wiring
(sales dept `live: false`), OpenCompany delivery server (support dept `live: false`).
See `company-manifest.json` for per-department state and root `TEAM.md` for ownership.

## Stack & map

Vite 5 + vanilla JS (ESM, `"type": "module"`). No framework. Node `.mjs` ops scripts.
Deploy: Vercel static SPA. Shared multi-agent context: `../../TEAM.md` (read before acting).

| Path | What it is |
|---|---|
| `index.html`, `src/app.js`, `src/style.css` | Storefront (landing + packages) |
| `src/data/products.json` | Package data + `stripeUrl` per package |
| `server/stripe-webhook.mjs` | Node webhook :8787, verifies Stripe HMAC, triggers delivery |
| `api/fulfill.js` | Vercel serverless fulfillment → provisioning queue |
| `scripts/gen-stripe-links.mjs` | Creates Stripe Payment Links → writes into products.json |
| `scripts/spinup.mjs` | Provisions a bought company |
| `scripts/auto-complete.mjs` | Hook run hourly by the autonomous-os cron — keep it working |
| `provisioning/companies/` | Buyer provisioning queue |
| `company-manifest.json` | Department live/blocker status |
| `leads.json` | OpenCompany lead-gen output |
| `dist/` | Generated build output — **never edit** |

Env (`.env` from `.env.example`, never commit): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `OPENCOMPANY_URL`, `PORT`.

## Session loop — every AI session follows this

1. **Load context:** root `TEAM.md` (Current focus) + this file. If touching status: `company-manifest.json`.
2. **Baseline:** `git status` (note dirty files) → `npm run build` must pass before you change anything.
3. **State the change** in one sentence before editing: what, which files, how verified.
4. **Implement:** smallest change that works; follow existing patterns (vanilla JS ESM, `.mjs` scripts).
5. **Verify** per change type (see `WORKFLOW.md` verification matrix).
6. **Commit** in this repo: `feat|fix|chore|docs: <what>`. Never push unless asked.
7. **Close:** if project status changed, update root `TEAM.md` + `company-manifest.json`.
   Every handoff returns a verifiable handle: URL, file path, or test command.

## Hard rules

- Never commit `.env`, keys, or buyer data (emails/session IDs).
- Never edit `dist/` — build output only.
- No new frameworks or heavy deps without approval; vanilla JS + Vite only.
- Do not break the live landing page — it is selling. Payments changes must keep the
  demo + Gumroad fallback working.
- Deploy only via `DEPLOY.md`. Note: `vercel` CLI hangs on this host — use local build +
  `vercel.static.json` or GitHub push → Vercel auto-deploy.
- Detailed playbooks, verification matrix, and prompt templates: `WORKFLOW.md`.
