import products from './data/products.json';

const cards = document.getElementById('cards');

function card(p, featured) {
  const li = p.features.map((f) => `<li>${f}</li>`).join('');
  const buyHref = p.stripeUrl && !p.stripeUrl.includes('PLACEHOLDER') ? p.stripeUrl : '#';
  const buyCls = buyHref === '#' ? 'buy disabled' : 'buy';
  const buyLabel = buyHref === '#' ? 'Link pending' : 'Subscribe · monthly via Stripe';
  return `
    <div class="card ${featured ? 'featured' : ''}">
      <h3>${p.name}</h3>
      <div class="tag">${p.tagline}</div>
      <div class="price">$${p.priceMonthly}<small> /month</small></div>
      <ul>${li}</ul>
      <div class="best">${p.bestFor}</div>
      <a class="${buyCls}" href="${buyHref}" target="_blank" rel="noopener">${buyLabel}</a>
    </div>`;
}

// Feature the middle package by default.
const featuredSlug = 'growth-squad';
cards.innerHTML = products.products
  .map((p) => card(p, p.slug === featuredSlug))
  .join('');

console.log(`[ai-company-store] rendered ${products.products.length} packages`);
