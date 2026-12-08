#!/usr/bin/env bash
# Owner tool: test, deploy the license Worker and upload its secrets in one go.
#
#   workers/license/scripts/deploy.sh [--skip-tests] [--skip-deploy] [--skip-secrets] [--dry-run]
#
# Secret values are never echoed, never passed as command-line arguments and
# never written anywhere: each one is piped to `wrangler secret put` on stdin.
# For each NAME below the value comes from, in order:
#   1. $NAME_FILE   path to a file holding the value
#   2. $NAME        the value itself (e.g. from your shell, `read -s NAME`)
#   3. the default file in ~/.marmoui-secrets/ listed below, if it exists
# A secret with no value is skipped and its current value in Cloudflare kept.
#
#   STRIPE_SECRET_KEY        restricted key rk_test_/rk_live_  (default file: ~/.marmoui-secrets/stripe-restricted-key)
#   STRIPE_WEBHOOK_SECRET    whsec_...  (default file: ~/.marmoui-secrets/stripe-webhook-secret,
#                            the file stripe-setup.mjs --secret-out writes)
#   ED25519_PRIVATE_KEY_K1   PKCS#8 PEM (default file: ~/.marmoui-secrets/ed25519-k1.pem)
#   RESEND_API_KEY           re_...     (default file: ~/.marmoui-secrets/resend-api-key)
#   OWNER_EMAIL              dispute and failure notices (default file: ~/.marmoui-secrets/owner-email)
#   REVOKED                  comma-separated cus_ ids (default file: ~/.marmoui-secrets/revoked);
#                            an empty value is uploaded as a single space
#
# Needs: Node >= 20, a Cloudflare login (`npx wrangler@4 login`) or
# CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID in the environment.

set -euo pipefail
set +x # never trace: a trace would print secret values

cd "$(dirname "$0")/.."

SECRETS_DIR="${MARMOUI_SECRETS_DIR:-$HOME/.marmoui-secrets}"
WRANGLER=(npx --yes wrangler@4)

skip_tests=0
skip_deploy=0
skip_secrets=0
dry_run=0
for arg in "$@"; do
  case "$arg" in
    --skip-tests) skip_tests=1 ;;
    --skip-deploy) skip_deploy=1 ;;
    --skip-secrets) skip_secrets=1 ;;
    --dry-run) dry_run=1 ;;
    -h | --help)
      sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "deploy.sh: unknown option $arg" >&2
      exit 2
      ;;
  esac
done

run() {
  if [ "$dry_run" = 1 ]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

default_file() {
  case "$1" in
    STRIPE_SECRET_KEY) echo "$SECRETS_DIR/stripe-restricted-key" ;;
    STRIPE_WEBHOOK_SECRET) echo "$SECRETS_DIR/stripe-webhook-secret" ;;
    ED25519_PRIVATE_KEY_K1) echo "$SECRETS_DIR/ed25519-k1.pem" ;;
    RESEND_API_KEY) echo "$SECRETS_DIR/resend-api-key" ;;
    OWNER_EMAIL) echo "$SECRETS_DIR/owner-email" ;;
    REVOKED) echo "$SECRETS_DIR/revoked" ;;
  esac
}

# Pipe one secret to wrangler on stdin. Prints only the name and its source.
put_secret() {
  local name="$1" file_var="${1}_FILE" file="" source=""
  if [ -n "${!file_var:-}" ]; then
    file="${!file_var}"
    source="\$$file_var"
  elif [ -n "${!name+x}" ]; then
    source="\$$name"
  elif [ -f "$(default_file "$name")" ]; then
    file="$(default_file "$name")"
    source="$file"
  else
    echo "  - $name: no value (set ${name}_FILE or $name); keeping the current secret"
    return 0
  fi

  if [ -n "$file" ] && [ ! -r "$file" ]; then
    echo "deploy.sh: $name: cannot read $file" >&2
    return 1
  fi

  if [ "$name" = "STRIPE_SECRET_KEY" ]; then
    local head
    if [ -n "$file" ]; then head="$(head -c 8 "$file")"; else head="${!name:0:8}"; fi
    case "$head" in
      rk_live_ | rk_test_) ;;
      sk_live_ | sk_test_)
        # Most likely the full key exported for stripe-setup.mjs. The Worker
        # should hold a restricted key only.
        if [ "${ALLOW_FULL_STRIPE_KEY:-}" != 1 ]; then
          echo "deploy.sh: STRIPE_SECRET_KEY is a full sk_ key; give the Worker a restricted rk_ key via STRIPE_SECRET_KEY_FILE (README step 2.4), or set ALLOW_FULL_STRIPE_KEY=1" >&2
          return 1
        fi
        echo "  ! uploading a full sk_ key (ALLOW_FULL_STRIPE_KEY=1)"
        ;;
      *) echo "deploy.sh: STRIPE_SECRET_KEY does not look like a Stripe key" >&2; return 1 ;;
    esac
  fi

  echo "  - $name (from $source)"
  [ "$dry_run" = 1 ] && return 0

  if [ -n "$file" ]; then
    if [ "$name" = "REVOKED" ] && [ ! -s "$file" ]; then
      printf ' ' | "${WRANGLER[@]}" secret put "$name" >/dev/null
    elif [ "$name" = "ED25519_PRIVATE_KEY_K1" ]; then
      "${WRANGLER[@]}" secret put "$name" <"$file" >/dev/null
    else
      # Strip the trailing newline so the secret is the bare value.
      printf '%s' "$(cat "$file")" | "${WRANGLER[@]}" secret put "$name" >/dev/null
    fi
  else
    local value="${!name}"
    [ "$name" = "REVOKED" ] && [ -z "$value" ] && value=" "
    printf '%s' "$value" | "${WRANGLER[@]}" secret put "$name" >/dev/null
  fi
}

if [ "$skip_tests" = 0 ]; then
  echo "==> Tests"
  run node --test test/
fi

if [ "$skip_deploy" = 0 ]; then
  echo "==> Deploy (wrangler@4)"
  run "${WRANGLER[@]}" deploy
fi

if [ "$skip_secrets" = 0 ]; then
  echo "==> Secrets"
  for name in STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET ED25519_PRIVATE_KEY_K1 RESEND_API_KEY OWNER_EMAIL REVOKED; do
    put_secret "$name"
  done
fi

echo
echo "==> Custom domain: api.marmoui.com"
if grep -Eq '^[[:space:]]*routes[[:space:]]*=' wrangler.toml; then
  echo "  wrangler.toml already declares routes; the deploy above attached them."
  echo "  Check: curl -s https://api.marmoui.com/v1/health"
else
  cat <<'EOF'
  Workers custom domains need the marmoui.com zone on Cloudflare (Cloudflare
  nameservers). A CNAME from another DNS host (e.g. Name.com) to workers.dev
  does not work for Workers.

  1. If marmoui.com is not yet a Cloudflare zone: Cloudflare dashboard > Add a
     domain > marmoui.com, copy the existing records (www -> Pages, MX,
     Resend's DKIM/SPF), then switch the nameservers at the registrar.
  2. In wrangler.toml, uncomment:
       routes = [
         { pattern = "api.marmoui.com", custom_domain = true }
       ]
     and set `workers_dev = false`.
  3. Re-run: scripts/deploy.sh --skip-secrets
     (Wrangler creates the DNS record and certificate.)
     Dashboard alternative: Workers & Pages > marmo-license > Settings >
     Domains & Routes > Add > Custom domain > api.marmoui.com.
  4. Check: curl -s https://api.marmoui.com/v1/health
EOF
fi
