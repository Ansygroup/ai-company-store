// Verifies every package card renders a WORKING call-to-action:
// a real checkout URL, or a mailto: request-access link — never a dead stub.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const products = JSON.parse(readFileSync(resolve(root, 'src/data/products.json'), 'utf8'));
let src = readFileSync(resolve(root, 'src/app.js'), 'utf8');
src = src.replace(/^import products from .*$/m, '');

const captured = { innerHTML: '' };
const document = { getElementById: () => captured };
const fn = new Function('products', 'document', 'console', src);
fn(products, document, { log: () => {} });

const html = captured.innerHTML;
const hrefs = [...html.matchAll(/<a class="buy" href="([^"]+)"/g)].map((m) => m[1]);
let fail = 0;
console.log(`packages: ${products.products.length} · CTAs rendered: ${hrefs.length}`);
if (hrefs.length !== products.products.length) { console.log('FAIL: missing CTA(s)'); fail++; }
hrefs.forEach((h, i) => {
  const slug = products.products[i].slug;
  const dead = /placeholder|example\.com/i.test(h);
  const ok = !dead && (h.startsWith('mailto:') || /^https:\/\/(buy\.stripe\.com|[a-z0-9.-]*gumroad\.com)/.test(h));
  console.log(`${ok ? 'PASS' : 'FAIL'} ${slug} -> ${h.slice(0, 72)}`);
  if (!ok) fail++;
});
console.log(fail === 0 ? 'ALL CHECKOUT CTAs OK' : `${fail} FAILURE(S)`);
process.exit(fail === 0 ? 0 : 1);
