#!/usr/bin/env node
/**
 * spinup.mjs — turns a paid package into a running "company" for the buyer.
 *
 * Reads the Stripe webhook provisioning queue (written by api/fulfill.js),
 * maps the package → departments (see company-manifest.json), and:
 *   1. logs which departments go live for this buyer
 *   2. writes a per-buyer company record (ready for OpenCompany handoff)
 *
 * This is the bridge between "store sells" and "company runs". Until the
 * OpenCompany server is deployed, it produces a ready-to-provision manifest;
 * when OpenCompany is live, step 3 would call its API to spin the agents.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

const MANIFEST = 'C:/Users/ansy0/ZCodeProject/projects/ai-company-store/company-manifest.json';
const QUEUE = 'C:/Users/ansy0/ZCodeProject/projects/ai-company-store/provisioning/queue.log';
const OUT = 'C:/Users/ansy0/ZCodeProject/projects/ai-company-store/provisioning/companies';

function log(m) { process.stdout.write(`[spinup ${new Date().toISOString()}] ${m}\n`); }

if (!existsSync(MANIFEST)) { log('⚠ no company-manifest.json'); process.exit(1); }
const company = JSON.parse(readFileSync(MANIFEST, 'utf8'));

if (!existsSync(QUEUE)) { log('no paid packages yet — queue empty'); process.exit(0); }

const lines = readFileSync(QUEUE, 'utf8').split('\n').filter(Boolean);
const sales = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
if (sales.length === 0) { log('queue empty'); process.exit(0); }

mkdirSync(OUT, { recursive: true });

for (const s of sales) {
  const depts = company.packages[s.package] || company.packages['starter-agent'];
  const record = {
    buyer: s.email,
    package: s.package,
    spunUpAt: new Date().toISOString(),
    departments: depts.map((id) => {
      const d = company.departments.find((x) => x.id === id);
      return { id, name: d?.name, live: d?.live || false, driver: d?.driver };
    }),
  };
  const file = `${OUT}/${s.sessionId}.json`;
  if (existsSync(file)) continue; // idempotent
  writeFileSync(file, JSON.stringify(record, null, 2));
  appendFileSync(`${OUT}/index.log`, `${JSON.stringify(record)}\n`);
  log(`✅ company spun up for ${s.email} (${s.package}): ${depts.length} departments`);
  for (const d of record.departments) log(`   • ${d.name} — ${d.live ? 'LIVE' : 'queued (OpenCompany pending)'}`);
}
log('done.');
