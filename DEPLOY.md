# Deploy — AI-Company Store

Three moving parts: **storefront** (static, Vercel), **webhook** (Node server), **OpenCompany** (delivery engine).

---

## 1. Storefront → Vercel

The landing page is a static Vite build. No server needed.

```bash
# local build check
npm install
npm run build          # → dist/

# deploy (Vercel CLI or GitHub import)
vercel --prod          # or push to GitHub + import in Vercel dashboard
```

**Vercel settings** (auto-detected from `vite.config.js`):
- Build command: `npm run build`
- Output dir: `dist`
- Framework: Vite

After deploy, set the site URL in `products.json` redirect (the `after_completion` URL
in `scripts/gen-stripe-links.mjs` points to `https://ansygroup.com/thanks?slug=…`).

---

## 2. Generate Stripe Payment Links

Needs `STRIPE_SECRET_KEY` (live or test) from the `Operator Signal` account.

```bash
STRIPE_SECRET_KEY=sk_live_xxx npm run stripe:links
# writes stripeUrl into src/data/products.json → buttons go live
# re-run build + redeploy after this
```

Idempotent: re-running skips packages that already have a real link.

---

## 3. Webhook → OpenCompany (delivery trigger)

Runs as a long-lived Node process. Host it anywhere that holds a Node process
(fly.io, Render, a VM, or the same box as OpenCompany).

```bash
# env
export STRIPE_WEBHOOK_SECRET=whsec_xxx        # from Stripe dashboard
export OPENCOMPANY_URL=http://localhost:5678  # or your OpenCompany host
export PORT=8787

npm run webhook     # listens on :8787 /stripe/webhook
```

### Register the endpoint in Stripe
1. Stripe Dashboard → Developers → Webhooks → Add endpoint
2. URL: `https://<your-host>/stripe/webhook`
3. Events: `checkout.session.completed` only
4. Copy the **signing secret** (`whsec_…`) → `STRIPE_WEBHOOK_SECRET`
5. The webhook verifies the HMAC signature before trusting any event.

### What it does
On `checkout.session.completed` → reads `metadata.slug` → `POST /webhook/deliver`
to OpenCompany with `{ slug, email, sessionId, amount }` → OpenCompany's
**AI Company Delivery** workflow scopes the package, writes `builds/<sessionId>.json`,
and emails the buyer an intake form.

---

## 4. OpenCompany (delivery engine)

```bash
cd OpenCompany_study
npm start            # boots the orchestration backend on :5678
```

Import both workflows from `.opencompany/workflows/`:
- `AI Company Lead Gen.json` — fills `leads.json` (optional top-of-funnel)
- `AI Company Delivery.json` — triggered by the webhook after payment

> OpenCompany needs Python + Temporal + Redis. If you only want the store live
> first, deploy steps 1–3 and stub the delivery (email the buyer manually) until
> OpenCompany is up.

---

## Env summary

| Var | Where | Purpose |
|---|---|---|
| `STRIPE_SECRET_KEY` | local (link gen) | create Payment Links |
| `STRIPE_WEBHOOK_SECRET` | webhook host | verify Stripe events |
| `OPENCOMPANY_URL` | webhook host | point at OpenCompany |
| `PORT` | webhook host | webhook listen port (def 8787) |

---

## Flow (end to end)

```
visitor → ansygroup.com/#packages → Stripe checkout
        ↓ checkout.session.completed
stripe-webhook (:8787) → verifies sig → POST /webhook/deliver
        ↓
OpenCompany "AI Company Delivery" → build plan + intake email
        ↓
buyer replies → you/OpenCompany build the AI company → handoff
```
