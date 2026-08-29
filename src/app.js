import products from './data/products.json';

// Contact inbox used when no real checkout link exists yet. A mailto CTA is
// guaranteed-working with zero backend, unlike a dead Gumroad/Stripe stub.
const CONTACT = 'ansy0@ansygroup.com';

const cards = document.getElementById('cards');

// Case-INSENSITIVE placeholder detection. (Previous bug: only 'PLACEHOLDER'
// was matched, so lowercase '...-placeholder' Gumroad stubs were treated as
// real links and every buyer was sent to a 404.)
const isReal = (url) => Boolean(url) && !/placeholder|example\.com/i.test(url) && !url.trim().endsWith('#');

function requestAccessHref(p) {
  const subject = `Request access: ${p.name} ($${p.priceMonthly}/month)`;
  const body = [
    `I'd like to start ${p.name} ($${p.priceMonthly}/month${p.trialDays ? `, ${p.trialDays}-day demo` : ''}).`,
    '',
    'Company:',
    'What the agents should do first:',
    '',
    '(Sent from ai-company-store)',
  ].join('\n');
  return `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function card(p, featured) {
  const li = p.features.map((f) => `<li>${f}</li>`).join('');
  const stripeOk = isReal(p.stripeUrl);
  const gumOk = isReal(p.gumroadUrl);
  const trial = p.trialDays ? ` · ${p.trialDays}-day demo` : '';

  let buyHref;
  let buyLabel;
  let note = '';
  if (stripeOk) {
    buyHref = p.stripeUrl;
    buyLabel = `Start${trial} · via Stripe`;
  } else if (gumOk) {
    buyHref = p.gumroadUrl;
    buyLabel = `Get started${trial} · via Gumroad`;
  } else {
    // No live checkout for this package yet — capture the buyer instead of
    // sending them to a broken link or charging the wrong amount.
    buyHref = requestAccessHref(p);
    buyLabel = `Request access${trial}`;
    note = '<div class="note">Self-serve checkout opens shortly — requests are answered within 24h.</div>';
  }

  return `
    <div class="card ${featured ? 'featured' : ''}">
      <h3>${p.name}</h3>
      <div class="tag">${p.tagline}</div>
      <div class="price">$${p.priceMonthly}<small> /month</small></div>
      <ul>${li}</ul>
      ${p.bestFor ? `<div class="best">${p.bestFor}</div>` : ''}
      <a class="buy" href="${buyHref}"${buyHref.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"'}>${buyLabel}</a>
      ${note}
    </div>`;
}

// Feature the middle package by default.
const featuredSlug = 'growth-squad';
cards.innerHTML = products.products
  .map((p) => card(p, p.slug === featuredSlug))
  .join('');

const liveCheckouts = products.products.filter((p) => isReal(p.stripeUrl) || isReal(p.gumroadUrl)).length;
console.log(`[ai-company-store] rendered ${products.products.length} packages · ${liveCheckouts} with live checkout`);
