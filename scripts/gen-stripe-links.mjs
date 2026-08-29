#!/usr/bin/env node
/**
 * gen-stripe-links.mjs — creates a Stripe Payment Link per AI-company package
 * and writes the URL back into src/data/products.json (stripeUrl field).
 *
 * Prereqs:
 *   - STRIPE_SECRET_KEY in env (sk_live_... or sk_test_...)
 *   - Each product needs a one-time Price created from product.price (USD).
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_live_xxx node scripts/gen-stripe-links.mjs
 *
 * Idempotent: if a product already has a stripeUrl that isn't a placeholder,
 * it's skipped (delete the stripeUrl field to regenerate).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const productsPath = resolve(root, 'src/data/products.json');
const key = process.env.STRIPE_SECRET_KEY;

if (!key) {
  console.error('STRIPE_SECRET_KEY not set. Usage: STRIPE_SECRET_KEY=sk_... node scripts/gen-stripe-links.mjs');
  process.exit(1);
}

const data = JSON.parse(readFileSync(productsPath, 'utf8'));
const api = 'https://api.stripe.com/v1';
const auth = 'Basic ' + Buffer.from(key + ':').toString('base64');

async function post(path, body) {
  const r = await fetch(api + path, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  const j = await r.json();
  if (j.error) throw new Error(`Stripe ${path} failed: ${j.error.message}`);
  return j;
}

async function gen(product) {
  if (product.stripeUrl && !product.stripeUrl.includes('PLACEHOLDER')) {
    console.log(`⏭  skip ${product.slug} (already has link)`);
    return product;
  }
  console.log(`➕ ${product.slug} — $${product.priceMonthly}/mo`);
  const prod = await post('/products', {
    name: product.name,
    description: product.tagline,
    metadata: { slug: product.slug },
  });
  const price = await post('/prices', {
    product: prod.id,
    currency: product.currency || 'usd',
    unit_amount: Math.round(product.priceMonthly * 100),
    recurring_interval: 'month',
  });
  const link = await post('/payment_links', {
    line_items: JSON.stringify([{ price: price.id, quantity: 1 }]),
    subscription_data: JSON.stringify({}),
    metadata: JSON.stringify({ slug: product.slug }),
    after_completion: JSON.stringify({ type: 'redirect', redirect: { url: 'https://ansygroup.com/thanks?slug=' + product.slug } }),
    ...(product.trialDays ? { 'subscription_data[trial_period_days]': String(product.trialDays) } : {}),
  });
  return { ...product, stripeProductId: prod.id, stripePriceId: price.id, stripeUrl: link.url };
}

const updated = [];
for (const p of data.products) updated.push(await gen(p));
writeFileSync(productsPath, JSON.stringify({ products: updated }, null, 2) + '\n');
console.log('✅ wrote payment links to src/data/products.json');
