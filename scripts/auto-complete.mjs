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

function log(msg) {
  console.log(`[auto-complete ${new Date().toISOString()}] ${msg}`);
}

// Cron-safe git options: do NOT redirect stdin. Windows Git Credential Manager
// fails with "stdin is not a tty" when stdin is a pipe/closed; inheriting the
// parent's stdin avoids that. GIT_TERMINAL_PROMPT=0 / GCM_TERMINAL_PROMPT=0
// keep it non-interactive (no password prompts) when no credential is present.
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_TERMINAL_PROMPT: "0" };
// execSync THROWS 'Error: stdin is not a tty' when stdio[0]='inherit' and
// process.stdin is not a TTY -- which is exactly the cron case. Inherit only
// when a real TTY exists; otherwise pipe (GIT_TERMINAL_PROMPT=0 keeps it
// non-interactive so an empty stdin is never read).
const GIT_STDIN = process.stdin.isTTY ? 'inherit' : 'pipe';
// encoding is REQUIRED: without it execSync resolves to a Buffer and both
// .stdout/.stderr are undefined, which silently produced the false
// 'nothing to push' message.
const GIT_OPT = { cwd: root, env: GIT_ENV, encoding: 'utf8', stdio: [GIT_STDIN, 'pipe', 'pipe'] };

// git push writes its progress/summary ('To github.com...', 'Everything
// up-to-date') to STDERR, not stdout. With stdio[2]='pipe' that was
// discarded, so every run -- success or no-op -- logged the same false
// 'nothing to push'. Capture stderr so the audit trail is truthful.
function tryGitPush(branch) {
  try {
    const r = execSync(`git push origin ${branch}`, GIT_OPT);
    return ((r.stdout || '') + (r.stderr || '')).trim();
  } catch (e) {
    // Push actually failed: surface stderr, rethrow so the outer handler logs it.
    const detail = ((e.stdout || '') + (e.stderr || '')).trim() || e.message;
    const err = new Error(detail);
    err.pushFailed = true;
    throw err;
  }
}

// 1. Stripe links (needs key)
if (existsSync(envPath)) {
  const env = readFileSync(envPath, 'utf8');
  const m = env.match(/STRIPE_SECRET_KEY=(\S+)/);
  if (m && m[1] && m[1].startsWith('sk_')) {
    log('STRIPE_SECRET_KEY found — generating subscription links…');
    try {
      // Pass the key into the child: gen-stripe-links.mjs reads
      // process.env.STRIPE_SECRET_KEY and does NOT parse .env itself, so
      // without this the child always saw 'not set' and links never generated.
      execSync('npm run stripe:links', { ...GIT_OPT, env: { ...GIT_ENV, STRIPE_SECRET_KEY: m[1] } });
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
    execSync('git add -A', GIT_OPT);
  // Secret-leak guard: `git add -A` must never stage credentials, even if a
  // .gitignore rule is missing/altered. Runs AFTER add, BEFORE commit.
  const staged = execSync('git diff --cached --name-only', {
    cwd: root, encoding: 'utf8', env: GIT_ENV
  }).split(/\r?\n/).filter(Boolean);
  const SECRET = /(^|\/)\.env($|\.)|\.pem$|\.key$|^id_(rsa|ed25519)$|\.p12$|credentials?\.json$/i;
  const leaks = staged.filter((f) => SECRET.test(f));
  if (leaks.length) {
    log(`\u26d0 ABORT — refusing to commit credential file(s): ${leaks.join(', ')}`);
    log('   Unstage them and add a .gitignore rule, then re-run.');
    process.exit(1);
  }
  if (staged.length) log(`staged ${staged.length} file(s): ${staged.join(', ')}`);
    execSync('git -c user.email="ansy0@ansygroup.com" -c user.name="ansy0" commit -q -m "chore: auto-complete pending work"', GIT_OPT);
  }
  let branch = 'main';
  try {
    branch = execSync('git branch --show-current', { cwd: root, encoding: 'utf8', env: GIT_ENV }).trim() || 'main';
  } catch (e) {
    log('branch detect failed (using main): ' + e.message.split(String.fromCharCode(10))[0]);
  }
  const pushOut = tryGitPush(branch);
  if (pushOut) log(pushOut);
  else log('✅ nothing to push (already in sync with origin)');
} catch (e) {
  log(`⚠ git push skipped/failed: ${e.message.split('\n')[0]}`);
}

log('done.');
