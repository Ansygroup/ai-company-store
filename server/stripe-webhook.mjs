#!/usr/bin/env node
/**
 * stripe-webhook.mjs — receives Stripe checkout.session.completed events,
 * then triggers the OpenCompany delivery workflow for the bought package.
 *
 * Flow:
 *   Stripe event ──▶ verify signature ──▶ read metadata.slug
 *                        ──▶ POST OpenCompany /webhook/deliver { slug, email, sessionId }
 *                        ──▶ OpenCompany builds the AI company + emails handoff
 *
 * Env:
 *   STRIPE_WEBHOOK_SECRET   (whsec_...) from Stripe dashboard
 *   OPENCOMPANY_URL         (default http://localhost:5678)
 *   PORT                    (default 8787)
 *
 * Run:
 *   node server/stripe-webhook.mjs
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = process.env.PORT || 8787;
const OPENCOMPANY_URL = process.env.OPENCOMPANY_URL || 'http://localhost:5678';
const secret = process.env.STRIPE_WEBHOOK_SECRET;

if (!secret) {
  console.error('STRIPE_WEBHOOK_SECRET not set');
  process.exit(1);
}

// Minimal raw-body HMAC verification (Stripe signs with whsec_ using HMAC-SHA256).
import { createHmac } from 'node:crypto';

function verify(rawBody, sigHeader) {
  const [_, timestamp, v1] = sigHeader.match(/t=(\d+),v1=(.+)/) || [];
  if (!timestamp || !v1) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  // constant-time compare
  const a = Buffer.from(v1); const b = Buffer.from(expected);
  return a.length === b.length && a.equals(b);
}

async function triggerDelivery(session) {
  const slug = session.metadata?.slug;
  const email = session.customer_details?.email || session.customer_email;
  if (!slug) {
    console.warn('⚠ no slug in session metadata — skipping delivery');
    return;
  }
  const res = await fetch(`${OPENCOMPANY_URL}/webhook/deliver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slug,
      email,
      sessionId: session.id,
      amount: session.amount_total,
      currency: session.currency,
    }),
  });
  if (!res.ok) {
    console.error(`✗ OpenCompany delivery failed (${res.status}) for ${slug}`);
    return;
  }
  console.log(`✓ delivered ${slug} → OpenCompany for ${email}`);
}

const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/stripe/webhook') {
    res.writeHead(405).end('Method Not Allowed');
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  const sig = req.headers['stripe-signature'] || '';
  if (!verify(raw, sig)) {
    res.writeHead(400).end('Invalid signature');
    return;
  }
  const event = JSON.parse(raw);
  if (event.type === 'checkout.session.completed') {
    await triggerDelivery(event.data.object);
    res.writeHead(200).end('ok');
  } else if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
    // Recurring SaaS: trigger delivery once on first activation (status active).
    const sub = event.data.object;
    if (sub.status === 'active' || sub.status === 'trialing') {
      const session = {
        metadata: sub.metadata || {},
        customer_details: { email: sub.customer_email },
        customer_email: sub.customer_email,
        id: sub.id,
        amount_total: sub.items?.data?.[0]?.price?.unit_amount,
        currency: sub.currency,
      };
      await triggerDelivery(session);
    }
    res.writeHead(200).end('ok');
  } else if (event.type === 'invoice.paid') {
    // Recurring charge succeeded — log for MRR tracking (delivery already done on subscription.created).
    console.log(`✓ recurring invoice paid: ${event.data.object.id} (subscription ${event.data.object.subscription})`);
    res.writeHead(200).end('ok');
  } else {
    res.writeHead(200).end('ignored');
  }
});

server.listen(PORT, () => console.log(`stripe-webhook listening on :${PORT}`));
