/**
 * Transactional email via Resend (https://resend.com/docs/api-reference/emails/send-email).
 *
 * Two messages: the license delivery email (to the buyer) and the dispute
 * notice (to the owner). Bodies are built here as plain text plus a minimal
 * HTML version; every interpolated value is HTML-escaped.
 */

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';
export const DEFAULT_MAIL_FROM = 'Marmo <license@marmoui.com>';

export const LIFETIME_SENTENCE =
  'Pro features for one GitHub owner, no expiry, all CLI and Action releases. ' +
  'Does not include Team features or any future hosted service.';

/**
 * GitHub Action reference shown in the install snippet. The Action repo is
 * not published yet; override with the ACTION_REF var once it is.
 */
export const DEFAULT_ACTION_REF = 'mahmoudilyan/marmo-drift-action@v1';

const PLAN_NAMES = { pro: 'Marmo Pro', team: 'Marmo Team', lifetime: 'Marmo Founding Lifetime Pro' };

export class EmailError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'EmailError';
    this.status = status;
  }
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(unixSeconds) {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

/**
 * Build the license delivery email.
 * @param {{key: string, plan: string, org: string, exp: number|null}} license
 * @param {{actionRef?: string}} [opts]
 * @returns {{subject: string, text: string, html: string}}
 */
export function buildLicenseEmail({ key, plan, org, exp }, { actionRef = DEFAULT_ACTION_REF } = {}) {
  const planName = PLAN_NAMES[plan] || 'Marmo';
  const validity =
    exp == null
      ? LIFETIME_SENTENCE
      : `This key is valid until ${formatDate(exp)} and renews automatically while your subscription is active ` +
        '(the CLI and Action refresh it for you; run `npx marmoui license refresh` to do it by hand).';

  const snippets = [
    { title: '1. CLI', body: `npx marmoui license activate ${key}` },
    {
      title: '2. GitHub Action',
      body:
        'Add a repository or organization secret named MARMO_LICENSE with the key above, then:\n\n' +
        `  - uses: ${actionRef}\n` +
        '    with:\n' +
        '      license-key: ${{ secrets.MARMO_LICENSE }}',
    },
    { title: '3. Claude Code hook', body: 'npx marmoui hook install' },
  ];

  const subject = `Your ${planName} license key`;

  const text = [
    `Thanks for buying ${planName}.`,
    '',
    `Licensed GitHub owner: ${org}`,
    '',
    'Your license key:',
    '',
    key,
    '',
    validity,
    '',
    'Install',
    '-------',
    ...snippets.flatMap((s) => [s.title, '', s.body, '']),
    'Wrong GitHub owner? Reply to this email and we will fix it.',
    'Manage billing: https://www.marmoui.com/manage',
    '',
    'Marmo',
  ].join('\n');

  const pre = (s) =>
    `<pre style="background:#f4f4f5;padding:12px;border-radius:6px;white-space:pre-wrap;word-break:break-all;font-size:13px">${escapeHtml(s)}</pre>`;
  const html = [
    '<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;line-height:1.5;color:#18181b;max-width:600px">',
    `<p>Thanks for buying <strong>${escapeHtml(planName)}</strong>.</p>`,
    `<p>Licensed GitHub owner: <strong>${escapeHtml(org)}</strong></p>`,
    '<p>Your license key:</p>',
    pre(key),
    `<p>${escapeHtml(validity)}</p>`,
    '<h3>Install</h3>',
    ...snippets.map((s) => `<p><strong>${escapeHtml(s.title)}</strong></p>${pre(s.body)}`),
    '<p>Wrong GitHub owner? Reply to this email and we will fix it.<br>',
    'Manage billing: <a href="https://www.marmoui.com/manage">marmoui.com/manage</a></p>',
    '<p>Marmo</p>',
    '</body></html>',
  ].join('');

  return { subject, text, html };
}

/**
 * Build the owner notice for `charge.dispute.created`.
 * @param {{disputeId: string, chargeId: string|null, customerId: string|null, amount: number|null, currency: string|null, reason: string|null}} d
 */
export function buildDisputeEmail(d) {
  const lines = [
    'A payment was disputed.',
    '',
    `Dispute:  ${d.disputeId}`,
    `Charge:   ${d.chargeId || 'unknown'}`,
    `Customer: ${d.customerId || 'unknown'}`,
    `Amount:   ${d.amount != null ? `${(d.amount / 100).toFixed(2)} ${String(d.currency || '').toUpperCase()}` : 'unknown'}`,
    `Reason:   ${d.reason || 'unknown'}`,
    '',
    'If this was a Founding Lifetime purchase, add the customer id to the REVOKED',
    'secret of the license Worker (comma-separated) and to the revoked list in the',
    'next CLI release. Subscription keys lapse on their own once payment stops.',
  ];
  const text = lines.join('\n');
  const html = `<!doctype html><html><body><pre style="font-family:ui-monospace,monospace">${escapeHtml(text)}</pre></body></html>`;
  return { subject: `[Marmo] Dispute opened ${d.disputeId}`, text, html };
}

/**
 * Send an email with Resend.
 * @param {{RESEND_API_KEY?: string, MAIL_FROM?: string}} env
 * @param {{to: string, subject: string, text: string, html: string, idempotencyKey?: string}} msg
 */
export async function sendEmail(env, { to, subject, text, html, idempotencyKey }) {
  if (!env.RESEND_API_KEY) throw new EmailError('email is not configured', 500);
  const headers = {
    Authorization: `Bearer ${env.RESEND_API_KEY}`,
    'Content-Type': 'application/json',
  };
  // Resend de-duplicates sends with the same key for 24 h, which absorbs
  // Stripe's at-least-once webhook redelivery.
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey.slice(0, 256);

  let res;
  try {
    res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ from: env.MAIL_FROM || DEFAULT_MAIL_FROM, to: [to], subject, text, html }),
    });
  } catch {
    throw new EmailError('email request failed', 502);
  }
  if (!res.ok) throw new EmailError(`email provider returned ${res.status}`, 502);
  return res.json().catch(() => ({}));
}
