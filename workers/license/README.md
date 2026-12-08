# Marmo license Worker (`api.marmoui.com`)

A Cloudflare Worker that issues and refreshes Marmo Pro/Team/Lifetime license keys. It keeps no state: the customer, subscription status and `github_owner` all live in Stripe. Keys are Ed25519-signed, and the CLI and GitHub Action verify them offline.

This folder is **standalone**. It is not part of the pnpm workspace (`pnpm-workspace.yaml` only covers `apps/*` and `packages/*`) and has no dependencies. Wrangler runs through `npx wrangler@4`.

```
src/index.js     router + route handlers
src/license.js   key format, sign / parse / verify (pure, WebCrypto only)
src/stripe.js    Stripe REST client (API version pinned) + webhook signature check
src/email.js     Resend client + email bodies
scripts/sign-key.mjs      owner tool: sign a key by hand
scripts/stripe-setup.mjs  owner tool: create/update every Stripe object (idempotent)
scripts/deploy.sh         owner tool: test, deploy, upload secrets, custom-domain steps
test/*.test.js   node:test suite (throwaway keys, mocked fetch)
```

## Routes

| Route | Behaviour |
|---|---|
| `GET /v1/health` | `{ok: true, service}` |
| `GET /v1/claim?session_id=cs_...` | Retrieves the Checkout Session (expanding `subscription`, `line_items.data.price.product` and `customer`). Requires `status=complete` and `payment_status` of `paid` or `no_payment_required`; for subscriptions the subscription must still be `active`, `trialing` or `past_due` (a replayed session id cannot renew an unpaid or canceled subscription), and customers in `REVOKED` get 403. A checkout for a product without `metadata.plan` (another product on the same Stripe account) gets 404, and the webhook acknowledges it with `handled: false`. Returns `{key, plan, org, exp}`. The same session always returns the same key (`iat` = session `created`, and Ed25519 signatures are deterministic). |
| `POST /v1/refresh {key}` | Accepts any correctly signed key of any age. Returns 403 when `cus` is in `REVOKED`. A lifetime key comes back unchanged. For a subscription key it checks the subscription in Stripe: `active`, `trialing` or `past_due` gets a new key (exp = item `current_period_end` + 14 days, org from customer metadata); any other status gets 403 `{"error":"subscription inactive"}`. |
| `POST /v1/webhook` | Checks the Stripe signature (HMAC-SHA256, 300 s tolerance, constant-time compare). `checkout.session.completed` and `checkout.session.async_payment_succeeded`: copies `github_owner` into the customer's metadata (never overwrites an existing value), then emails the key through Resend. `charge.dispute.created`: emails `OWNER_EMAIL`. Every other event gets a 200 and nothing happens. |
| `OPTIONS` | CORS preflight for `/v1/claim` and `/v1/refresh`. Allowed origins: `https://www.marmoui.com` and `http://localhost:3000`. |

Errors are always JSON `{"error": "..."}`: 400 bad input, 401 invalid key, 402 checkout not paid, 403 revoked or inactive, 404 unknown session or subscription, 422 invalid GitHub owner, 502 Stripe or Resend failure, 500 misconfiguration. Stripe messages, secrets and stack traces never reach the response.

How plans and orgs are worked out:

- **plan** comes from the price's `metadata.plan` (`pro|team|lifetime`), falling back to the product's `metadata.plan`. Price ids are never hardcoded.
- **org** is the customer's `metadata.github_owner` when set, else the `github_owner` custom field. It is lowercased and must match `^[a-z0-9](?:[a-z0-9-]{0,38})$`. `"*"` is never issued here; only hand-signed keys use it.
- **exp** is `subscription.items.data[0].current_period_end + 14 days` for subscriptions (Stripe API `2025-03-31.basil` moved the period to the item), and `null` for one-time (lifetime) payments.

## Setup

### 1. Signing key

Run this once, on the owner's machine. The private key never enters the repo.

```sh
mkdir -p ~/.marmoui-secrets && chmod 700 ~/.marmoui-secrets
openssl genpkey -algorithm ed25519 -out ~/.marmoui-secrets/ed25519-k1.pem
chmod 600 ~/.marmoui-secrets/ed25519-k1.pem
# Public half (must equal the k1 key embedded in the CLI, Action and src/license.js):
openssl pkey -in ~/.marmoui-secrets/ed25519-k1.pem -pubout
```

Production `k1` is already fixed (`MCowBQYDK2VwAyEAdWU0Ir9ruXheog+BqlV3dRIxYrUvd0AS6Vtw3xJW2og=`). Only generate a new pair when rotating. In that case, give it a new `kid` (`k2`), embed its public key in the CLI and Action, add it to `PUBLIC_KEYS`, set `SIGNING_KID = "k2"`, and store the key as `ED25519_PRIVATE_KEY_K2`. Keep `k1` in `PUBLIC_KEYS` so old keys can still refresh.

### 2. Stripe (test mode first): `scripts/stripe-setup.mjs`

One idempotent command creates or updates everything. Re-running it changes nothing that is already right and never duplicates objects.

```sh
cd workers/license
read -rs STRIPE_SECRET_KEY && export STRIPE_SECRET_KEY   # paste sk_test_... (not echoed)
node scripts/stripe-setup.mjs --dry-run                  # read-only preview
node scripts/stripe-setup.mjs \
  --secret-out ~/.marmoui-secrets/stripe-webhook-secret \
  --env-out ~/.marmoui-secrets/site-checkout.env
unset STRIPE_SECRET_KEY
```

What it sets up (Stripe API version pinned to `2025-03-31.basil`, the same as the Worker):

| Object | How a re-run finds it | Settings |
|---|---|---|
| Products `Marmo Pro`, `Marmo Pro Annual`, `Marmo Team`, `Marmo Team Annual`, `Marmo Founding Lifetime` | `metadata.marmo_key` | `metadata.plan` = `pro`/`team`/`lifetime`. Annual plans are separate products so `FOUNDER40` can be limited to them. |
| Prices $19/mo, $190/yr, $49/mo, $490/yr, $249 one-time | `lookup_key` `marmo_pro_monthly`, `marmo_pro_annual`, `marmo_team_monthly`, `marmo_team_annual`, `marmo_lifetime` | `metadata.plan`. If an amount differs, a new price takes over the lookup key and the old one is archived. |
| Coupon `FOUNDER40` | id | 40% off, `duration: once`, `applies_to` the two annual products. Coupons cannot be edited, so a mismatching one stops the run with instructions. |
| Promotion code `FOUNDER40` | `code` | Points at the coupon. Once you deactivate it (end of the launch window), re-runs leave it off. |
| 5 Payment Links | `metadata.marmo_link` | Promotion codes allowed; required text field key `githubowner` (Stripe keys must be alphanumeric; the Worker matches `githubowner` and `github_owner`), label "GitHub user or org that will run Marmo"; redirect to `https://www.marmoui.com/claim#session_id={CHECKOUT_SESSION_ID}` (a fragment never reaches servers or analytics; `/claim` also accepts `?session_id=`); billing address required; tax ID collection on. Lifetime only: `customer_creation: always` (otherwise a one-time payment has no customer and the key falls back to `cus = cs_...`) and a 30 completed-session cap. Deactivated links are never reactivated. |
| Webhook `https://api.marmoui.com/v1/webhook` | URL | API version `2025-03-31.basil`; events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.dispute.created`. |
| Customer portal configuration | `metadata.marmo_key` | Cancel at period end, update payment method, invoice history, customer details, switch among the four Pro/Team prices (prorated); hosted login page on. |

Output: progress on stderr, and on stdout a JSON document with `links` (the five Payment Link URLs), `portalLoginUrl` and `env`, the `NEXT_PUBLIC_CHECKOUT_*` and `NEXT_PUBLIC_STRIPE_PORTAL_URL` lines for the site (also written to `--env-out`). Set them as GitHub **repository variables** (not secrets; they are public URLs), for example `gh variable set NEXT_PUBLIC_CHECKOUT_PRO_MONTHLY --body "https://buy.stripe.com/..."`, then run the "Docs Site Deploy" workflow, which passes them into the static build. Unset variables make the pricing buttons fall back to a mailto link.

Safety:

- The key is read from `STRIPE_SECRET_KEY` and never printed. A live key (`sk_live_`/`rk_live_`) is refused unless you pass `--live`.
- The webhook signing secret is written only to the `--secret-out` file (mode 600), never to the terminal. Stripe returns it only when the endpoint is created, so without `--secret-out` the endpoint is not created. To get a new secret for an existing endpoint, pass `--recreate-webhook --secret-out <file>`.
- The setup key needs write access to products, prices, coupons, promotion codes, Payment Links, webhook endpoints and portal configurations, so use the account's secret key here, and only here. The Worker gets the restricted key below.

Then, by hand:

1. **Restricted API key** for the Worker, with these permissions: Checkout Sessions read, Subscriptions read, Charges read, Prices and Products read, Customers write. Save it to `~/.marmoui-secrets/stripe-restricted-key` (`chmod 600`).
2. To go live after the end-to-end test: run the script again with the live key and `--live`, and a separate `--secret-out` file.

### 3. Resend

Verify `marmoui.com` (DNS records) in Resend and create an API key with send-only access. The sender defaults to `Marmo <license@marmoui.com>`; override it with the `MAIL_FROM` var in `wrangler.toml`.

### 4. Deploy, secrets and custom domain: `scripts/deploy.sh`

```sh
workers/license/scripts/deploy.sh             # tests, deploy, then every secret
workers/license/scripts/deploy.sh --dry-run   # show what would run and where each value comes from
```

It runs `node --test test/`, then `npx wrangler@4 deploy`, then `npx wrangler@4 secret put` for each secret, piping the value on stdin: values are never echoed, never passed as arguments and never written anywhere. Secrets never go in `wrangler.toml` or the repo. For each name the value comes from `$NAME_FILE` (a path), else `$NAME`, else the default file below; a secret with no value is skipped and keeps its current value in Cloudflare.

| Secret | Default file (`~/.marmoui-secrets/`) |
|---|---|
| `STRIPE_SECRET_KEY` (restricted `rk_` key; a full `sk_` key is refused unless `ALLOW_FULL_STRIPE_KEY=1`) | `stripe-restricted-key` |
| `STRIPE_WEBHOOK_SECRET` | `stripe-webhook-secret` (what `stripe-setup.mjs --secret-out` wrote) |
| `ED25519_PRIVATE_KEY_K1` | `ed25519-k1.pem` |
| `RESEND_API_KEY` | `resend-api-key` |
| `OWNER_EMAIL` (dispute and failure notices) | `owner-email` |
| `REVOKED` (comma-separated `cus_` ids; empty is uploaded as a single space) | `revoked` |

Options: `--skip-tests`, `--skip-deploy`, `--skip-secrets`, `--dry-run`. Wrangler needs `npx wrangler@4 login` or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

Optional vars (`wrangler.toml` `[vars]`): `MAIL_FROM`, `SIGNING_KID` (default `k1`), `ACTION_REF` (the Action shown in the email, default `mahmoudilyan/marmo-drift-action@v1`, the same slug the site and docs use), `PUBLIC_KEYS` (JSON `{"kid": "<SPKI PEM or JWK x>"}`; replaces the built-in `k1` map, for rotation only).

For local `npx wrangler@4 dev`, put the same names in `.dev.vars`, which is git-ignored, and use Stripe test-mode keys. `stripe listen --forward-to localhost:8787/v1/webhook` prints a local `whsec_`.

### 5. Custom domain

`deploy.sh` ends by printing these steps. `api.marmoui.com` is served as a Workers **custom domain**, which needs the `marmoui.com` zone on Cloudflare (a CNAME from another DNS host to `workers.dev` does not work for Workers). With the zone on Cloudflare, uncomment the `routes` block in `wrangler.toml` (`{ pattern = "api.marmoui.com", custom_domain = true }`), set `workers_dev = false`, and run `scripts/deploy.sh --skip-secrets`; Wrangler creates the DNS record and certificate. Check with `curl -s https://api.marmoui.com/v1/health`.

### 6. Revoking a lifetime key (chargebacks)

Add the customer id to `REVOKED` (`npx wrangler@4 secret put REVOKED`). This blocks `/v1/refresh` straight away, but lifetime keys verify offline, so also add the id to the revoked list shipped with the next CLI release. Subscription keys need no action: once payment stops, they lapse at period end + 14 days.

## Hand-issued keys

```sh
node scripts/sign-key.mjs --key ~/.marmoui-secrets/ed25519-k1.pem --plan lifetime --org someorg
node scripts/sign-key.mjs --key ~/.marmoui-secrets/ed25519-k1.pem --plan pro --org '*' --cus audit-acme --days 365
```

The key goes to stdout and the decoded payload to stderr. Options: `--cus` (default `manual`), `--sub`, `--days N` (exp = now + N days; omit it for no expiry) and `--kid` (default `k1`). The script verifies its own output, and warns when the private key does not match the production public key for that `kid`, because released CLIs would reject such a key.

## Tests

```sh
npm test    # node --test test/*.test.js  (Node >= 20, no install needed)
```

The tests generate throwaway Ed25519 keypairs, inject them through `PUBLIC_KEYS` and `ED25519_PRIVATE_KEY_K1`, and mock `fetch` for Stripe and Resend. They never touch the production key or the network.

## Production deployment (current)

marmoui.com DNS is at Name.com, not on Cloudflare, so a Workers custom domain is
not available. The Worker therefore runs as a **Cloudflare Pages project in
advanced mode**:

- project `marmo-license`; `api.marmoui.com` is a Pages custom domain with a
  Name.com `CNAME api → marmo-license.pages.dev`
- deploy: copy `src/*.js` into `<dir>/_worker.js/`, then
  `npx wrangler@4 pages deploy <dir> --project-name marmo-license --branch main`
- secrets: `npx wrangler@4 pages secret put NAME --project-name marmo-license`
  (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, ED25519_PRIVATE_KEY_K1, and
  RESEND_API_KEY / OWNER_EMAIL once email is set up)
- without RESEND_API_KEY the webhook still copies `github_owner` and returns 200;
  buyers get their key on /claim only
