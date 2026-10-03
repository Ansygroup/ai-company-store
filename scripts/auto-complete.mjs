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

// Two Node quirks made every run report a FALSE 'nothing to push':
//   1. execSync WITH encoding returns a plain STRING, not {stdout,stderr},
//      so reading r.stdout/r.stderr yielded undefined.
//   2. git writes its push summary ('Everything up-to-date', 'To github...',
//      and any rejection/error text) to STDERR, so stdio[2]='pipe' threw it away.
// Fix: redirect stderr into stdout (2>&1) and use the returned string. Failure
// detection is unaffected -- git reports rejection via a non-zero exit status.

// This host sees INTERMITTENT TCP-connect failures to github.com:443 (plain
// https://github.com timed out on 1 of 4 probes while the identical request
// succeeded moments later; git ls-remote + push both then succeeded). A single
// attempt therefore reports a false "skipped/failed". Retry ONLY transport
// errors, with backoff; auth/permission rejections are never retried.
const TRANSIENT_NET =
  /could not connect|failed to connect|connection (reset|refused|timed out)|operation timed out|network is unreachable|early eof|ssl_error|rpc failed|tls/i;
const BACKOFF_MS = [0, 3000, 12000, 30000];
const firstLine = (m) => String(m).split(String.fromCharCode(10))[0];
// Synchronous sleep (child_process is sync here); Atomics.wait blocks without
// pulling in a timer or an extra child process.
const sleepSync = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

function pushOnce(branch) {
  try {
    return execSync(`git push origin ${branch} 2>&1`, GIT_OPT).trim();
  } catch (e) {
    // git's real rejection/auth text is in e.stdout (stderr was merged by
    // 2>&1); e.message is only 'Command failed: ...'. Rethrow with the real
    // text so the outer handler logs something actionable.
    const detail = (e.stdout || '').trim() || String(e.message).split('\n')[0];
    throw new Error(detail);
  }
}

function tryGitPush(branch, attempts = BACKOFF_MS.length) {
  let last;
  for (let i = 0; i < attempts; i++) {
    sleepSync(BACKOFF_MS[i]);
    try {
      return pushOnce(branch);
    } catch (e) {
      last = e;
      const transient = TRANSIENT_NET.test(e.message);
      log(`   push attempt ${i + 1}/${attempts} failed [${transient ? 'transient network' : 'permanent'}]: ${firstLine(e.message)}`);
      if (!transient) break;
    }
  }
  throw last;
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
