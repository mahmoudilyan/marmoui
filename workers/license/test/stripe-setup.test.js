/**
 * scripts/stripe-setup.mjs against an in-memory fake Stripe (mocked fetch).
 * Never touches the network.
 */

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  CLAIM_URL,
  STRIPE_API_VERSION,
  WEBHOOK_EVENTS,
  WEBHOOK_URL,
  encodeForm,
  keyMode,
  run,
} from '../scripts/stripe-setup.mjs';

const KEY = 'sk_test_unit_dummy_key_value';
const WHSEC = 'whsec_fake_secret_from_fake_stripe';

/** Parse Stripe-style form params back into nested objects/arrays. */
function decodeForm(str) {
  const root = {};
  for (const [rawKey, value] of new URLSearchParams(str)) {
    const parts = rawKey.replace(/\]/g, '').split('[');
    let node = root;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      const nextIsIndex = !last && /^\d+$/.test(parts[i + 1]);
      if (last) node[part] = value;
      else node = node[part] ??= nextIsIndex ? [] : {};
    });
  }
  return root;
}

const bool = (v) => v === true || v === 'true';

/** Minimal stateful fake of the Stripe endpoints the script uses. */
function fakeStripe() {
  const db = { products: [], prices: [], coupons: [], promos: [], links: [], webhooks: [], portals: [] };
  let seq = 0;
  const nextId = (p) => `${p}_${++seq}`;
  const calls = [];
  const list = (data) => ({ object: 'list', data, has_more: false });
  const err = (status, code, message) => ({ status, body: { error: { code, message } } });

  function route(method, path, q, b) {
    let m;
    if (path === '/v1/products' && method === 'GET') return list(db.products.filter((p) => !q.active || p.active));
    if (path === '/v1/products' && method === 'POST') {
      const p = { id: nextId('prod'), active: true, name: b.name, metadata: b.metadata || {} };
      db.products.push(p);
      return p;
    }
    if ((m = path.match(/^\/v1\/products\/(\w+)$/)) && method === 'POST') {
      const p = db.products.find((x) => x.id === m[1]);
      Object.assign(p, { name: b.name ?? p.name, metadata: { ...p.metadata, ...(b.metadata || {}) } });
      return p;
    }
    if (path === '/v1/prices' && method === 'GET') {
      const keys = q.lookup_keys || [];
      return list(db.prices.filter((p) => p.active && keys.includes(p.lookup_key)));
    }
    if (path === '/v1/prices' && method === 'POST') {
      if (bool(b.transfer_lookup_key)) for (const p of db.prices) if (p.lookup_key === b.lookup_key) p.lookup_key = null;
      const p = {
        id: nextId('price'),
        active: true,
        product: b.product,
        currency: b.currency,
        unit_amount: Number(b.unit_amount),
        lookup_key: b.lookup_key,
        recurring: b.recurring ? { interval: b.recurring.interval, interval_count: 1 } : null,
        metadata: b.metadata || {},
      };
      db.prices.push(p);
      return p;
    }
    if ((m = path.match(/^\/v1\/prices\/(\w+)$/)) && method === 'POST') {
      const p = db.prices.find((x) => x.id === m[1]);
      if (b.active !== undefined) p.active = bool(b.active);
      if (b.metadata) p.metadata = { ...p.metadata, ...b.metadata };
      return p;
    }
    if ((m = path.match(/^\/v1\/coupons\/(\w+)$/)) && method === 'GET') {
      const c = db.coupons.find((x) => x.id === m[1]);
      return c || err(404, 'resource_missing', 'No such coupon');
    }
    if (path === '/v1/coupons' && method === 'POST') {
      const c = {
        id: b.id,
        percent_off: Number(b.percent_off),
        duration: b.duration,
        applies_to: { products: b.applies_to.products },
        metadata: b.metadata || {},
      };
      db.coupons.push(c);
      return c;
    }
    if (path === '/v1/promotion_codes' && method === 'GET') return list(db.promos.filter((p) => p.code === q.code));
    if (path === '/v1/promotion_codes' && method === 'POST') {
      if (!b.coupon) return err(400, 'parameter_missing', 'coupon');
      const coupon = db.coupons.find((c) => c.id === b.coupon);
      const p = { id: nextId('promo'), active: true, code: b.code, coupon };
      db.promos.push(p);
      return p;
    }
    if (path === '/v1/payment_links' && method === 'GET') return list(db.links);
    if (path === '/v1/payment_links' && method === 'POST') {
      const l = { id: nextId('plink'), active: true, url: `https://buy.stripe.com/test_${seq}`, ...b, price: b.line_items[0].price };
      db.links.push(l);
      return l;
    }
    if ((m = path.match(/^\/v1\/payment_links\/(\w+)\/line_items$/)) && method === 'GET') {
      const l = db.links.find((x) => x.id === m[1]);
      return list([{ price: { id: l.price } }]);
    }
    if ((m = path.match(/^\/v1\/payment_links\/(\w+)$/)) && method === 'POST') {
      const l = db.links.find((x) => x.id === m[1]);
      Object.assign(l, b, { active: b.active === undefined ? l.active : bool(b.active) });
      return l;
    }
    if (path === '/v1/webhook_endpoints' && method === 'GET') return list(db.webhooks.map(({ secret, ...w }) => w));
    if (path === '/v1/webhook_endpoints' && method === 'POST') {
      const w = { id: nextId('we'), status: 'enabled', secret: WHSEC, url: b.url, enabled_events: b.enabled_events, api_version: b.api_version };
      db.webhooks.push(w);
      return w;
    }
    if ((m = path.match(/^\/v1\/webhook_endpoints\/(\w+)$/)) && method === 'POST') {
      const w = db.webhooks.find((x) => x.id === m[1]);
      w.enabled_events = b.enabled_events;
      if (b.disabled !== undefined) w.status = bool(b.disabled) ? 'disabled' : 'enabled';
      const { secret, ...rest } = w;
      return rest;
    }
    if ((m = path.match(/^\/v1\/webhook_endpoints\/(\w+)$/)) && method === 'DELETE') {
      db.webhooks = db.webhooks.filter((x) => x.id !== m[1]);
      return { id: m[1], deleted: true };
    }
    if (path === '/v1/billing_portal/configurations' && method === 'GET') return list(db.portals);
    if (path === '/v1/billing_portal/configurations' && method === 'POST') {
      const c = { id: nextId('bpc'), active: true, ...b, login_page: { enabled: true, url: 'https://billing.stripe.com/p/login/test_abc' } };
      db.portals.push(c);
      return c;
    }
    if ((m = path.match(/^\/v1\/billing_portal\/configurations\/(\w+)$/)) && method === 'POST') {
      const c = db.portals.find((x) => x.id === m[1]);
      Object.assign(c, b, { login_page: c.login_page });
      return c;
    }
    return err(404, 'unknown_route', `${method} ${path}`);
  }

  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    const q = decodeForm(u.search.slice(1));
    const b = init.body ? decodeForm(init.body) : {};
    calls.push({ method, path: u.pathname, query: q, body: b, headers: init.headers, rawBody: init.body || '', url });
    const out = route(method, u.pathname, q, b);
    const status = out && out.status && out.body ? out.status : 200;
    const body = out && out.status && out.body ? out.body : out;
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  return { db, calls, fetchImpl, writes: () => calls.filter((c) => c.method !== 'GET') };
}

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'marmo-stripe-setup-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('stripe-setup', () => {
  it('encodes nested arrays with indexes', () => {
    const qs = encodeForm({ custom_fields: [{ key: 'a', label: { type: 'custom' } }], e: ['x', 'y'] }).toString();
    assert.equal(decodeURIComponent(qs), 'custom_fields[0][key]=a&custom_fields[0][label][type]=custom&e[0]=x&e[1]=y');
  });

  it('classifies keys', () => {
    assert.equal(keyMode('sk_test_x'), 'test');
    assert.equal(keyMode('rk_live_x'), 'live');
    assert.equal(keyMode('pk_test_x'), null);
  });

  it('refuses a live key without --live and sends nothing', async () => {
    const s = fakeStripe();
    await assert.rejects(run({ argv: [], env: { STRIPE_SECRET_KEY: 'sk_live_abc' }, fetchImpl: s.fetchImpl }), /live-mode key/);
    await assert.rejects(run({ argv: [], env: {}, fetchImpl: s.fetchImpl }), /not set/);
    assert.equal(s.calls.length, 0);
  });

  it('creates every object with the right params, then is idempotent', async () => {
    const s = fakeStripe();
    const logs = [];
    const secretOut = join(dir, 'whsec');
    const envOut = join(dir, 'site.env');
    const res = await run({
      argv: ['--secret-out', secretOut, '--env-out', envOut],
      env: { STRIPE_SECRET_KEY: KEY },
      fetchImpl: s.fetchImpl,
      log: (l) => logs.push(l),
    });

    // Every request: pinned version, key only in the Authorization header.
    for (const c of s.calls) {
      assert.equal(c.headers['Stripe-Version'], STRIPE_API_VERSION);
      assert.equal(c.headers.Authorization, `Bearer ${KEY}`);
      assert.ok(!c.url.includes(KEY) && !c.rawBody.includes(KEY));
    }

    // Products + prices
    assert.deepEqual(
      s.db.products.map((p) => p.name),
      ['Marmo Pro', 'Marmo Pro Annual', 'Marmo Team', 'Marmo Team Annual', 'Marmo Founding Lifetime'],
    );
    const price = (k) => s.db.prices.find((p) => p.lookup_key === k);
    assert.deepEqual(
      ['marmo_pro_monthly', 'marmo_pro_annual', 'marmo_team_monthly', 'marmo_team_annual', 'marmo_lifetime'].map((k) => [
        price(k).unit_amount,
        price(k).recurring && price(k).recurring.interval,
        price(k).metadata.plan,
      ]),
      [
        [1900, 'month', 'pro'],
        [19000, 'year', 'pro'],
        [4900, 'month', 'team'],
        [49000, 'year', 'team'],
        [24900, null, 'lifetime'],
      ],
    );

    // Coupon limited to the annual products; promo code points at it
    const annual = s.db.products.filter((p) => p.name.endsWith('Annual')).map((p) => p.id).sort();
    assert.deepEqual(s.db.coupons[0].applies_to.products.slice().sort(), annual);
    assert.equal(s.db.coupons[0].percent_off, 40);
    assert.equal(s.db.coupons[0].duration, 'once');
    assert.equal(s.db.promos[0].code, 'FOUNDER40');
    assert.equal(s.db.promos[0].coupon.id, 'FOUNDER40');

    // Payment links
    assert.equal(s.db.links.length, 5);
    for (const l of s.db.links) {
      assert.equal(l.allow_promotion_codes, 'true');
      assert.equal(l.billing_address_collection, 'required');
      assert.equal(l.tax_id_collection.enabled, 'true');
      assert.deepEqual(l.after_completion, { type: 'redirect', redirect: { url: CLAIM_URL } });
      assert.equal(l.custom_fields[0].key, 'githubowner');
      assert.match(l.custom_fields[0].key, /^[a-z0-9]+$/i);
      assert.equal(l.custom_fields[0].type, 'text');
      assert.equal(l.custom_fields[0].optional, 'false');
      assert.equal(l.custom_fields[0].label.custom, 'GitHub user or org that will run Marmo');
    }
    const lifetime = s.db.links.find((l) => l.metadata.marmo_link === 'marmo_lifetime');
    assert.equal(lifetime.customer_creation, 'always');
    assert.equal(lifetime.restrictions.completed_sessions.limit, '30');
    for (const l of s.db.links.filter((x) => x !== lifetime)) {
      assert.equal(l.customer_creation, undefined, 'customer_creation is payment-mode only');
      assert.equal(l.restrictions, undefined);
    }
    assert.ok(CLAIM_URL.includes('#session_id={CHECKOUT_SESSION_ID}'));

    // Webhook: events, version, secret only in the file (mode 600)
    assert.equal(s.db.webhooks.length, 1);
    assert.equal(s.db.webhooks[0].url, WEBHOOK_URL);
    assert.deepEqual(s.db.webhooks[0].enabled_events, WEBHOOK_EVENTS);
    assert.equal(s.db.webhooks[0].api_version, STRIPE_API_VERSION);
    assert.equal(readFileSync(secretOut, 'utf8'), `${WHSEC}\n`);
    assert.equal(statSync(secretOut).mode & 0o777, 0o600);
    assert.ok(!JSON.stringify(res).includes(WHSEC));
    assert.ok(!logs.join('\n').includes(WHSEC));
    assert.ok(!logs.join('\n').includes(KEY));

    // Portal
    const portal = s.db.portals[0];
    assert.equal(portal.features.subscription_cancel.enabled, 'true');
    assert.equal(portal.features.payment_method_update.enabled, 'true');
    assert.equal(portal.features.invoice_history.enabled, 'true');
    assert.equal(portal.features.subscription_update.enabled, 'true');
    assert.equal(portal.features.subscription_update.products.length, 4);
    assert.equal(portal.login_page.enabled, true);

    // Output
    assert.equal(res.mode, 'test');
    assert.deepEqual(Object.keys(res.links), ['proMonthly', 'proAnnual', 'teamMonthly', 'teamAnnual', 'lifetime']);
    assert.ok(res.env.includes(`NEXT_PUBLIC_CHECKOUT_LIFETIME=${lifetime.url}`));
    assert.ok(res.env.includes('NEXT_PUBLIC_STRIPE_PORTAL_URL=https://billing.stripe.com/p/login/test_abc'));
    assert.equal(readFileSync(envOut, 'utf8'), `${res.env.join('\n')}\n`);
    assert.equal(res.webhook.secretWritten, true);

    // Second run: nothing new is created; links keep their URLs.
    const before = s.calls.length;
    const res2 = await run({ argv: ['--secret-out', secretOut], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    const created = s.calls.slice(before).filter((c) => c.method === 'POST' && /^\/v1\/[a-z_/]+$/.test(c.path) && !/\/(prod|price|plink|bpc|we)_/.test(c.path));
    assert.deepEqual(created.map((c) => c.path), [], 'no create calls on re-run');
    assert.equal(s.db.products.length, 5);
    assert.equal(s.db.prices.length, 5);
    assert.equal(s.db.links.length, 5);
    assert.equal(s.db.promos.length, 1);
    assert.equal(s.db.webhooks.length, 1);
    assert.equal(s.db.portals.length, 1);
    assert.deepEqual(res2.links, res.links);
    assert.equal(res2.webhook.secretWritten, false);
  });

  it('never revives a deactivated link or promotion code', async () => {
    const s = fakeStripe();
    await run({ argv: ['--secret-out', join(dir, 'w')], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    s.db.links.find((l) => l.metadata.marmo_link === 'marmo_lifetime').active = false;
    s.db.promos[0].active = false;
    await run({ argv: [], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    assert.equal(s.db.links.length, 5);
    assert.equal(s.db.links.find((l) => l.metadata.marmo_link === 'marmo_lifetime').active, false);
    assert.equal(s.db.promos.length, 1);
    assert.equal(s.db.promos[0].active, false);
  });

  it('replaces a price whose amount changed and moves its link', async () => {
    const s = fakeStripe();
    await run({ argv: ['--secret-out', join(dir, 'w')], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    const old = s.db.prices.find((p) => p.lookup_key === 'marmo_pro_monthly');
    old.unit_amount = 1200; // simulate a hand-made price at another amount
    await run({ argv: [], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    const fresh = s.db.prices.find((p) => p.lookup_key === 'marmo_pro_monthly');
    assert.notEqual(fresh.id, old.id);
    assert.equal(fresh.unit_amount, 1900);
    assert.equal(old.active, false);
    const active = s.db.links.filter((l) => l.active && l.metadata.marmo_link === 'marmo_pro_monthly');
    assert.equal(active.length, 1);
    assert.equal(active[0].price, fresh.id);
  });

  it('skips webhook creation without --secret-out', async () => {
    const s = fakeStripe();
    const logs = [];
    const res = await run({ argv: [], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl, log: (l) => logs.push(l) });
    assert.equal(s.db.webhooks.length, 0);
    assert.equal(res.webhook.id, null);
    assert.match(logs.join('\n'), /--secret-out/);
  });

  it('rejects a mismatched existing coupon instead of silently using it', async () => {
    const s = fakeStripe();
    s.db.coupons.push({ id: 'FOUNDER40', percent_off: 40, duration: 'once', applies_to: { products: [] }, metadata: {} });
    await assert.rejects(run({ argv: [], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl }), /cannot be edited/);
  });

  it('--dry-run sends no writes', async () => {
    const s = fakeStripe();
    const res = await run({ argv: ['--dry-run', '--secret-out', join(dir, 'w')], env: { STRIPE_SECRET_KEY: KEY }, fetchImpl: s.fetchImpl });
    assert.equal(s.writes().length, 0);
    assert.equal(res.dryRun, true);
  });
});
