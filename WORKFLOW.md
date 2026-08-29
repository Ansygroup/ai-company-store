# WORKFLOW.md — AI session workflow for ai-company-store

This is the reference workflow for **any AI session** (Hermes, Partner, subagents, cron
auto-complete) working on this repo. The short version lives in `CLAUDE.md` and is
loaded automatically; this file is the deep version. Read `CLAUDE.md` first, then come
here for the playbook that matches your task type.

## Doc map

| Doc | Read when |
|---|---|
| `CLAUDE.md` | Always — auto-loaded, the session contract |
| `WORKFLOW.md` (this file) | Before a non-trivial change; contains playbooks + prompt templates |
| `README.md` | First time on the project; package prices, setup, flow |
| `DEPLOY.md` | Any deploy, Stripe link generation, or webhook hosting work |
| `../../TEAM.md` (root) | Start of every session — ownership, current focus, decisions log |
| `company-manifest.json` | Before/after anything that changes department status |

## Context map

| File | What it is | When it matters |
|---|---|---|
| `index.html` | Landing page markup | Storefront changes |
| `src/app.js`, `src/style.css` | Storefront logic + styles | Storefront changes |
| `src/data/products.json` | Package data; `stripeUrl` is `"PLACEHOLDER"` until links are generated | Payments; any price/package edit |
| `server/stripe-webhook.mjs` | Long-lived Node process on :8787; verifies Stripe HMAC; POSTs `/webhook/deliver` to OpenCompany | Payment fulfillment |
| `api/fulfill.js` | Vercel serverless fulfillment; writes to `provisioning/companies/` | Payment fulfillment |
| `scripts/gen-stripe-links.mjs` | Creates Stripe Payment Links, idempotent, writes into `products.json`; needs `STRIPE_SECRET_KEY` | Payments setup |
| `scripts/spinup.mjs` | Provisions a bought company | Delivery/provisioning |
| `scripts/auto-complete.mjs` | Entry point run hourly by the autonomous-os cron (`last-run*.log` at workspace root) | Keep it working; cron behavior |
| `provisioning/companies/` | Buyer provisioning queue (currently empty) | Delivery |
| `company-manifest.json` | Which departments are `live`, with evidence/blockers | Status changes |
| `leads.json` | OpenCompany lead-gen output | Lead-gen flow |
| `vercel.json` / `vercel.static.json` | Deploy configs (SPA rewrite; static fallback) | Deploys |
| `dist/` | Build output — generated, never edit | Never |

## Session workflow (detailed)

```
0. cd C:/Users/ansy0/ZCodeProject/projects/ai-company-store
1. git status                 # note dirty files; do not mix unrelated changes
2. Read root ../../TEAM.md    # "Current focus" + "Who owns what"
3. npm run build              # baseline must be green BEFORE editing
4. State the change in one sentence (what / files / how verified)
5. Implement (smallest change; existing patterns: vanilla JS ESM, .mjs scripts)
6. Verify per the matrix below
7. git add <files> && git commit -m "feat|fix|chore|docs: <what>"
8. Status changed? → update ../../TEAM.md + company-manifest.json
9. Report back a verifiable handle: URL, file path, or test command
```

Rules inside the loop:

- One change per commit. Never commit unrelated dirty files.
- Commit messages follow `feat|fix|chore|docs: <summary>` (the repo's history is
  mostly cron `chore:` commits — feature work should use `feat:`/`fix:`).
- Never push unless the session's owner asked for it. The Vercel project
  (`Ansygroup/ai-company-store`) auto-deploys from GitHub pushes — pushing IS deploying.
- If `npm run build` fails at step 3, fix the baseline first (or report it) — do not
  build new work on a broken tree.

## Verification matrix

| Change type | Verify before commit |
|---|---|
| Storefront (`index.html`, `src/app.js`, `src/style.css`) | `npm run build` → `npm run preview` → eyeball landing + package cards + CTA buttons |
| Package data (`src/data/products.json`) | `npm run build` + confirm JSON parses (`node -e "JSON.parse(require('fs').readFileSync('src/data/products.json'))"`) + prices/slugs match README table |
| Stripe links (`scripts/gen-stripe-links.mjs`) | Run with **test** key first: `STRIPE_SECRET_KEY=sk_test_xxx npm run stripe:links` → check `products.json` got real URLs → revert placeholder state before committing |
| Webhook (`server/stripe-webhook.mjs`) | `node --check server/stripe-webhook.mjs` → `npm run webhook` locally with dummy env → confirm it starts and rejects unsigned events |
| Fulfillment (`api/fulfill.js`, `scripts/spinup.mjs`, `provisioning/`) | `node --check api/fulfill.js` → run spinup in dry/test mode if available → confirm queue file lands in `provisioning/companies/` and gitignore/buyer-data rules hold |
| Deploy config (`vercel*.json`, `vite.config.js`) | `npm run build` → `npm run preview` → deep link into a non-root path resolves (SPA rewrite) |
| Docs only | Nothing to build; just confirm referenced paths exist |

## Change-type playbooks

### A. Storefront change
1. Baseline build green. 2. Edit `index.html` / `src/*`. 3. `npm run build` +
   `npm run preview`, eyeball every package card and both CTA paths (Stripe button +
   demo/Gumroad fallback). 4. Commit `feat: ...`. 5. Deploy only if the change must go
   live now (see Deploy playbook). **The landing page is live and selling — a broken
   page costs money.**

### B. Payments / Stripe change
1. Never hardcode keys; use `.env` (never committed). 2. Test with `sk_test_` key
   before touching live. 3. `gen-stripe-links` is idempotent — re-running skips packages
   that already have a real link. 4. If `products.json` gets real URLs, that change +
   redeploy go together; the `after_completion` redirect in the script must point at the
   deployed site (`https://ansygroup.com/thanks?slug=…`). 5. Webhook changes: verify
   HMAC signature stays enforced; endpoint must be registered in Stripe Dashboard for
   event `checkout.session.completed` only. 6. The demo + Gumroad fallback is the
   revenue path — never leave the store in a state where a buyer has no working checkout.

### C. Provisioning / delivery change
1. `api/fulfill.js` writes to `provisioning/companies/` — the path must stay
   `ZCodeProject/projects/ai-company-store/provisioning` (this was a bug once; see root
   TEAM.md decisions log). 2. Buyer PII (emails, session IDs) never gets committed. 3.
   `scripts/auto-complete.mjs` runs hourly via cron — if you change its contract, check
   the latest `../../last-run*.log` at workspace root for how the cron invokes it. 4.
   OpenCompany delivery (`server/stripe-webhook.mjs` → `POST /webhook/deliver` →
   `OPENCOMPANY_URL`) is currently not deployed; `sales`/`support` departments are
   `live: false` in `company-manifest.json`. Work that unblocks them should update the
   manifest.

### D. Deploy
Follow `DEPLOY.md`. Summary for this host:

- `vercel deploy` CLI hangs here (network). Two working paths:
  1. Build locally (`npm run build`) + static deploy via `vercel.static.json`.
  2. Commit + push → Vercel auto-deploys from GitHub (project `prj_tvexMODHVVIUhwG5w3eVMZM1lU1f`).
- After any Stripe link change: rebuild + redeploy, then verify the live buttons on the
  deployed URL.
- Rollback: `git revert` the offending commit and redeploy via path 1 or 2.

## Guardrails

- Secrets: `.env` stays out of git; keys never appear in code, logs, or commit messages.
- Buyer data: never commit emails, session IDs, or anything from `provisioning/companies/`.
- `dist/` is generated — never edit, never hand-patch.
- Dependencies: vanilla JS + Vite only. Adding a dependency requires an explicit OK from
  the session owner.
- Live-store protection: before declaring any storefront or payments change done, confirm
  the deployed page still renders and at least one checkout path works.
- Every handoff returns a verifiable handle (root TEAM.md verification rule): a URL,
  a file path, or a test command — not "done".

## Prompt templates

Copy the matching skeleton into any new session and fill the brackets. Each one embeds
the workflow so the session starts aligned.

**Feature:**
> Work on C:/Users/ansy0/ZCodeProject/projects/ai-company-store. Read CLAUDE.md and root
> TEAM.md first. Baseline: run `npm run build` — it must pass before you edit. Task:
> [FEATURE]. Files expected: [FILES]. Verify with: [COMMANDS]. Then commit
> `feat: [SUMMARY]` (no push) and update company-manifest.json/TEAM.md only if status
> changed. Report a verifiable handle.

**Bugfix:**
> Work on C:/Users/ansy0/ZCodeProject/projects/ai-company-store. Read CLAUDE.md first.
> Bug: [SYMPTOM]. Repro/expected: [DETAILS]. Find the root cause before patching,
> verify the fix with [COMMANDS], confirm `npm run build` green, commit
> `fix: [SUMMARY]` (no push), and report the verification output.

**Deploy:**
> Work on C:/Users/ansy0/ZCodeProject/projects/ai-company-store. Read DEPLOY.md and
> WORKFLOW.md deploy playbook. Deploy current HEAD: build locally, deploy via
> vercel.static.json (CLI hangs on this host). After deploy, verify the live URL renders
> and package CTAs work. Report the deployed URL.

**Provisioning / fulfillment:**
> Work on C:/Users/ansy0/ZCodeProject/projects/ai-company-store. Read CLAUDE.md and
> WORKFLOW.md playbook C. Task: [e.g. wire spinup to fulfill.js queue / test webhook
> locally]. Rules: buyer data never committed; provisioning path must stay
> projects/ai-company-store/provisioning; keep auto-complete.mjs working. Verify with
> [COMMANDS], commit, and update company-manifest.json if a department goes live.

**Status check (read-only):**
> Work on C:/Users/ansy0/ZCodeProject/projects/ai-company-store. Read company-manifest.json,
> root TEAM.md, latest ../../last-run*.log, and `git log --oneline -10`. Report: what is
> live, what is blocked, what the cron has been doing, and the single highest-leverage
> next action. Do not change anything.

## Maintenance

- Keep `CLAUDE.md` ≤ ~80 lines — it is loaded into every session's context.
- When a workflow rule changes (new deploy path, new script contract, new env var),
  update both files in the same commit that changes the behavior.
- This workflow does not cover the business/order lifecycle in depth — that reference
  is `DEPLOY.md` § "Flow (end to end)" + `README.md` § Flow.
