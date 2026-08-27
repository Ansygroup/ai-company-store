# AI-Company Store

Sell turnkey AI-native companies. Landing page → Stripe → OpenCompany delivery.

## Stack

| Layer | Tech | Repo path |
|---|---|---|
| Storefront | Vite + vanilla JS + Tailwind-ish CSS | `src/` |
| Payments | Stripe Payment Links (per package) | `scripts/gen-stripe-links.mjs` |
| Lead-gen | OpenCompany workflow | `OpenCompany_study/.opencompany/workflows/AI Company Lead Gen.json` |
| Delivery | OpenCompany agents (build the bought company) | OpenCompany backend |

## Packages

| Slug | Name | Price | What you get |
|---|---|---|---|
| `starter-agent` | Starter Agent Company | $490 | 1 AI agent, live in 48h |
| `growth-squad` | Growth Squad | $1,490 | 3 agents + shared CRM |
| `full-company-os` | Full Company OS | $3,990 | 7 agents + site + payments |

## Setup

```bash
# 1. Install + run storefront
npm install && npm run dev          # http://localhost:5173

# 2. Generate Stripe Payment Links (needs STRIPE_SECRET_KEY)
STRIPE_SECRET_KEY=sk_live_xxx npm run stripe:links
#   → writes stripeUrl into src/data/products.json; buttons go live

# 3. Lead-gen (OpenCompany)
#   - Start OpenCompany (cd OpenCompany_study && npm start)
#   - Import .opencompany/workflows/AI Company Lead Gen.json
#   - POST /webhook/leadgen with { "query": "<niche>" }
#   → appends scored + drafted leads to leads.json
```

## Flow

```
visitor → ansygroup.com/#packages → Stripe checkout
                                    ↓ (webhook on success)
                            OpenCompany delivery workflow
                                    ↓
                            AI company built + handed off
```

## Notes

- `products.json` carries `stripeUrl: "PLACEHOLDER"` until links are generated.
- The OpenCompany workflow writes to `leads.json` in this repo (or mount a shared volume).
- All prices one-time; Stripe connects to the `Operator Signal` account.
