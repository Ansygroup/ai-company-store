import products from './data/products.json';

// Live Stripe link that is already accepting payments (used as fallback until
// per-package subscription links are generated via STRIPE_SECRET_KEY).
const LIVE_FALLBACK = 'https://buy.stripe.com/eVqdR9fIT1ED12I20g0Jq06';

const cards = document.getElementById('cards');

function card(p, featured) {
  const li = p.features.map((f) => `<li>${f}</li>`).join('');
  const hasLink = p.stripeUrl && !p.stripeUrl.includes('PLACEHOLDER');
  const hasGum = p.gumroadUrl && !p.gumroadUrl.includes('PLACEHOLDER');
  // Prefer real per-package links; fall back to Gumroad (correct amount) then shared Stripe link.
  const buyHref = hasLink
    ? p.stripeUrl
    : hasGum
      ? p.gumroadUrl
      : `${LIVE_FALLBACK}?pkg=${p.slug}&utm_source=aicompanystore&utm_medium=web&utm_campaign=launch`;
  const trial = p.trialDays ? ` · ${p.trialDays}-day demo` : '';
  const buyLabel = hasLink ? `Start${trial} · via Stripe` : hasGum ? `Get started${trial} · via Gumroad` : `Get started${trial} · via Stripe`;
  return `
    <div class="card ${featured ? 'featured' : ''}">
      <h3>${p.name}</h3>
      <div class="tag">${p.tagline}</div>
      <div class="price">$${p.priceMonthly}<small> /month</small></div>
      <ul>${li}</ul>
      ${p.bestFor ? `<div class="best">${p.bestFor}</div>` : ''}
      <a class="buy" href="${buyHref}" target="_blank" rel="noopener">${buyLabel}</a>
    </div>`;
}

// Feature the middle package by default.
const featuredSlug = 'growth-squad';
cards.innerHTML = products.products
  .map((p) => card(p, p.slug === featuredSlug))
  .join('');

console.log(`[ai-company-store] rendered ${products.products.length} packages`);
