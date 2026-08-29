// Vercel Serverless Function — Stripe webhook → OpenCompany provisioning.
// No SDK: raw fetch to Stripe REST + writes a provisioning manifest.
// Mounted at /api/fulfill. Wire it as the Stripe webhook endpoint when the
// key is present; until then it returns a clear "not configured" status so
// the store stays honest about what's live.
//
// Flow:
//   1. Stripe POSTs `checkout.session.completed` (or payment_intent.succeeded)
//   2. We verify the signature (STRIPE_WEBHOOK_SECRET)
//   3. Look up the package from metadata.pkg (set by gen-stripe-links.mjs)
//   4. Write a provisioning manifest to ./provisioning/<session>.json
//      (the OpenCompany server reads these to spin up the buyer's company)
//   5. Return 200

const PROVISION_DIR = process.env.VERCEL ? '/tmp/provisioning' : 'C:/Users/ansy0/ZCodeProject/projects/ai-company-store/provisioning';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(200).json({ status: 'not_configured', note: 'set STRIPE_WEBHOOK_SECRET to enable fulfillment' });
  }

  // Verify signature
  const sig = req.headers['stripe-signature'];
  const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const [t, v] = (sig || '').split(',').map((s) => s.split('=')[1]);
  const crypto = await import('node:crypto');
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${payload}`, 'utf8').digest('hex');
  if (expected !== v) return res.status(400).json({ error: 'bad_signature' });

  const event = JSON.parse(payload);
  if (!['checkout.session.completed', 'payment_intent.succeeded'].includes(event.type)) {
    return res.status(200).json({ received: true, ignored: event.type });
  }

  const obj = event.data.object;
  const pkg = obj.metadata?.pkg || 'starter-agent';
  const email = obj.customer_email || obj.customer_details?.email || obj.receipt_email || 'unknown';
  const id = obj.id;

  const manifest = {
    provisionedAt: new Date().toISOString(),
    sessionId: id,
    package: pkg,
    email,
    status: 'pending_opencompany',
    source: 'ai-company-store',
  };

  try {
    const { mkdir, writeFile, appendFile } = await import('node:fs/promises');
    await mkdir(PROVISION_DIR, { recursive: true });
    await writeFile(`${PROVISION_DIR}/${id}.json`, JSON.stringify(manifest, null, 2));
    // Append to a queue the OpenCompany server polls
    await appendFile(`${PROVISION_DIR}/queue.log`, `${JSON.stringify(manifest)}\n`);
  } catch (e) {
    return res.status(500).json({ error: 'write_failed', detail: String(e) });
  }

  return res.status(200).json({ status: 'queued', package: pkg, email });
}
