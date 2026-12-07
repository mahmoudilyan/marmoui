#!/usr/bin/env node
/**
 * Owner tool: sign a Marmo license key by hand (audit clients, comps, tests).
 *
 *   node scripts/sign-key.mjs --key ~/.marmoui-secrets/ed25519-k1.pem \
 *     --plan lifetime --org someorg [--cus manual] [--sub sub_123] [--days N] [--kid k1]
 *
 * Prints the key on stdout and the decoded payload on stderr. The key is
 * self-verified with the private key's own public half, and the script warns
 * when that public key is not the one embedded for the kid in production
 * (i.e. the key would be rejected by released CLIs).
 *
 * --org accepts a GitHub login or "*" (any owner; hand-issued keys only).
 * --days N sets exp = now + N days; without it exp is null (no expiry).
 */

import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';

import {
  BUILTIN_PUBLIC_KEYS,
  PLANS,
  buildPayload,
  importPrivateKeyPem,
  importPublicKey,
  normalizeGithubOwner,
  signLicense,
  verifyLicense,
} from '../src/license.js';

const USAGE =
  'usage: node scripts/sign-key.mjs --key <pkcs8.pem> --plan <pro|team|lifetime> --org <login|*> ' +
  '[--cus manual] [--sub sub_...] [--days N] [--kid k1]';

function fail(msg) {
  process.stderr.write(`sign-key: ${msg}\n${USAGE}\n`);
  process.exit(1);
}

let args;
try {
  ({ values: args } = parseArgs({
    options: {
      key: { type: 'string' },
      plan: { type: 'string' },
      org: { type: 'string' },
      cus: { type: 'string', default: 'manual' },
      sub: { type: 'string' },
      days: { type: 'string' },
      kid: { type: 'string', default: 'k1' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  }));
} catch (err) {
  fail(err.message);
}
if (args.help) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(0);
}

if (!args.key) fail('--key is required');
if (!PLANS.includes(args.plan)) fail(`--plan must be one of ${PLANS.join(', ')}`);
if (!args.org) fail('--org is required');
const org = args.org === '*' ? '*' : normalizeGithubOwner(args.org);
if (!org) fail(`--org "${args.org}" is not a valid GitHub login`);

let exp = null;
const now = Math.floor(Date.now() / 1000);
if (args.days !== undefined) {
  const days = Number(args.days);
  if (!Number.isInteger(days) || days <= 0) fail('--days must be a positive integer');
  exp = now + days * 86400;
}
if (exp === null && args.plan !== 'lifetime') {
  process.stderr.write(`sign-key: warning: ${args.plan} key without --days never expires\n`);
}

const keyPath = args.key.replace(/^~(?=\/|$)/, homedir());
let pem;
try {
  pem = readFileSync(keyPath, 'utf8');
} catch (err) {
  fail(`cannot read ${keyPath}: ${err.code || err.message}`);
}

let privateKey;
let publicX;
try {
  privateKey = await importPrivateKeyPem(pem);
  // Derive the public half to self-verify and to compare with production.
  publicX = createPublicKey(createPrivateKey(pem)).export({ format: 'jwk' }).x;
} catch {
  fail(`${keyPath} is not an Ed25519 PKCS#8 PEM private key`);
}

const payload = buildPayload({
  kid: args.kid,
  plan: args.plan,
  cus: args.cus,
  sub: args.sub ?? null,
  org,
  iat: now,
  exp,
});
const license = await signLicense(payload, privateKey);

// Self-check: the key must verify with the matching public key.
await verifyLicense(license, { [args.kid]: await importPublicKey(publicX) });

if (BUILTIN_PUBLIC_KEYS[args.kid] && BUILTIN_PUBLIC_KEYS[args.kid] !== publicX) {
  process.stderr.write(
    `sign-key: warning: this private key does not match the production public key for "${args.kid}"; ` +
      'released CLIs will reject this key (fine for tests).\n',
  );
}
process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
process.stdout.write(`${license}\n`);
