#!/usr/bin/env node
/**
 * auto-complete.mjs — runs on a schedule (cron) and finishes any pending
 * revenue wiring the moment credentials appear — no prompt needed.
 *
 * Checks, in order:
 *   1. STRIPE_SECRET_KEY in .env  → generate subscription Payment Links
 *   2. git remote reachable        → commit + push pending work
 *
 * Safe to run repeatedly: idempotent (gen-stripe-links skips existing links).
 *
 * Usage (cron):
 *   0 * * * * node scripts/auto-complete.mjs   # hourly self-completion
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const envPath = resolve(root, '.env');


function tryGitPush(branch, cwd, env, log) {
  // Always pipe stdin: in non-TTY cron contexts 'inherit' makes Windows GCM
  // print "stdin is not a tty" and abort. GCM_TERMINAL_PROMPT=0 disables prompts.
  return execSync(`git push origin ${branch}`, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env }).toString().trim();
}
function log(msg) {
  console.log(`[auto-complete ${new Date().toISOString()}] ${msg}`);
}

// non-interactive git/credential env (cron-safe: no TTY prompts)
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_TERMINAL_PROMPT: "0" };

// 1. Stripe links (needs key)
if (existsSync(envPath)) {
  const env = readFileSync(envPath, 'utf8');
  const m = env.match(/STRIPE_SECRET_KEY=(\S+)/);
  if (m && m[1] && m[1].startsWith('sk_')) {
    log('STRIPE_SECRET_KEY found — generating subscription links…');
    try {
      execSync('npm run stripe:links', { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], env: GIT_ENV });
      log('✅ Stripe links generated');
    } catch (e) {
      log(`⚠ stripe:links failed: ${e.message}`);
    }
  } else {
    log('STRIPE_SECRET_KEY not set — skipping link generation');
  }
} else {
  log('no .env — skipping link generation');
}

// 2. Git push (needs remote auth)
try {
  let status = '';
  try {
    status = execSync('git status --short', { cwd: root, encoding: 'utf8', env: GIT_ENV }).trim();
  } catch (e) {
    log('git status failed (continuing): ' + e.message.split(String.fromCharCode(10))[0]);
  }
  if (status) {
    log('uncommitted work found — committing…');
    execSync('git add -A', { cwd: root, env: GIT_ENV });
    execSync('git -c user.email="ansy0@ansygroup.com" -c user.name="ansy0" commit -q -m "chore: auto-complete pending work"', { cwd: root, env: GIT_ENV });
  }
  let branch = 'main';
  try {
    branch = execSync('git branch --show-current', { cwd: root, encoding: 'utf8', env: GIT_ENV }).trim() || 'main';
  } catch (e) {
    log('branch detect failed (using main): ' + e.message.split(String.fromCharCode(10))[0]);
  }
  const pushOut = tryGitPush(branch, root, GIT_ENV, log);
  if (pushOut) log(pushOut);
  log('✅ pushed to origin');
} catch (e) {
  log(`⚠ git push skipped/failed: ${e.message.split('\n')[0]}`);
}

log('done.');
