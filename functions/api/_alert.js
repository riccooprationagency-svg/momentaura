/* Alerting the shop owner when an order is paid.
 *
 * OWNER DECISION (Ric, 20 Nov 2026): Telegram first, email second, WhatsApp later.
 * WhatsApp is out of scope and not stubbed here.
 *
 * NEVER BREAK THE MONEY PATH:
 *   - An alert failure, a timeout, a missing secret, or an API error must not
 *     change what settle() returns, must not delay the callback acknowledgement
 *     to Safaricom, and must not throw.
 *   - Run with waitUntil (when available in handler context).
 *   - Catch everything and log one line with reference and failure code, never
 *     the buyer's details and never the bot token or secrets.
 *
 * DUPLICATE BEATS MISSING:
 *   KV has no compare-and-set, so two concurrent settles (e.g. callback and
 *   status poll) can both observe "pending". A duplicate alert in that rare
 *   race is acceptable; a lost alert is not.
 *
 * NO MARKUP INJECTION:
 *   Buyer-supplied text is sent as plain text. Telegram omits parse_mode;
 *   email sends a `text` body, not HTML. All buyer-supplied fields are truncated
 *   to sane lengths (name 80, area 80, landmark 120) so Telegram limits (4096)
 *   cannot be exceeded.
 *
 * ENVIRONMENT:
 *   Alerts fire only when ALERT_ENVIRONMENT is exactly "production", a variable
 *   set by hand on the production environment in Cloudflare and nowhere else.
 *   Preview deployments have no such variable and do not alert.
 *
 *   It is an explicit opt-in rather than something read off the platform. The
 *   CF_PAGES_* variables are BUILD-TIME variables: Pages sets them while it builds
 *   the site, not in the Functions' runtime env, so a check on them here compares
 *   against values that are not there and quietly falls through to whatever the
 *   next line says. A variable the operator sets on production is the only thing
 *   this trusts, and the failure direction is the safe one: forget to set it and
 *   no alert is sent, which is visible, where a guess could alert from a preview.
 *
 *   DEPLOY STEP: set ALERT_ENVIRONMENT=production in the production environment
 *   (Pages > Settings > Variables and Secrets) before alerts are expected.
 */

import { imageFor, nameForSlug } from "./_order.js";
import { planOf } from "./_amounts.js";

const MAX_NAME = 80;
const MAX_AREA = 80;
const MAX_LANDMARK = 120;
const MAX_PHOTOS = 3;
const MAX_RECEIPT = 30;
const MAX_SLUG = 64;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function formatEastAfricaTime(timestamp) {
  const d = new Date(timestamp);
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Nairobi",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d) + " EAT"
  );
}

/* The name the order was placed under (written on the record when it was priced),
 * else the catalogue's, so an order for a product that has left the catalogue
 * still reads as what was bought. Then the colour and size, when there are any. */
function itemLabel(item) {
  const name = typeof item.name === "string" && item.name ? item.name : nameForSlug(item.slug);
  const options = [item.colour, item.size].filter((v) => typeof v === "string" && v);
  return options.length ? `${name} (${options.join(", ")})` : name;
}

const ksh = (value) => `KSh ${Number(value || 0).toLocaleString("en-KE")}`;

/* The shop's own address, for the links and the pictures. Configured and never
 * taken from a request; anything but https is no origin at all. */
function siteOrigin(env) {
  const origin = String(env?.SITE_ORIGIN || env?.MPESA_CALLBACK_ORIGIN || "").replace(/\/$/, "");
  return /^https:\/\//.test(origin) ? origin : "";
}

/* Each item line, followed the first time its product appears by a link to that
 * product's page. The link is built from the configured origin and the record's
 * slug and nothing else. With no origin, or a slug that is not shaped like one,
 * there is no link. */
function itemLinesWithLinks(env, items) {
  const origin = siteOrigin(env);
  const linked = new Set();
  return items.flatMap((item) => {
    const line = `${item.qty}x ${itemLabel(item)}`;
    const slug = item.slug;
    const usable = typeof slug === "string" && slug.length <= MAX_SLUG && SLUG.test(slug);
    if (!origin || !usable || linked.has(slug)) return [line];
    linked.add(slug);
    return [line, `Product: ${origin}/products/${slug}/`];
  });
}

export function formatAlertMessage(record, env) {
  const ref = record.reference || "";
  const plan = planOf(record);
  /* The order's total, which for a deposit order is more than the amount that
     arrived. A deposit order never prints a bare figure the reader could take for
     the whole payment: it says "Deposit paid" and what is still owed. */
  const total = ksh(plan.total);
  const money = plan.owing
    ? [`Pickup. Deposit paid: ${ksh(plan.deposit)}`, `Balance due at pickup: ${ksh(plan.balanceDue)}`, `Order total: ${total}`]
    : [total];

  const items = Array.isArray(record.items) ? record.items : [];
  const itemLines = itemLinesWithLinks(env, items);

  const name = typeof record.name === "string" ? record.name.trim().slice(0, MAX_NAME) : "";
  const phone = typeof record.msisdn === "string" ? record.msisdn : "";

  const d = record.delivery || {};
  const county = d.label || d.county || "";
  const area = typeof d.area === "string" ? d.area.trim().slice(0, MAX_AREA) : "";
  const landmark = typeof d.landmark === "string" ? d.landmark.trim().slice(0, MAX_LANDMARK) : "";
  /* A pickup order has no county, area or landmark: it names the place it is
     collected from, as it was recorded. */
  const delivery =
    plan.mode === "pickup"
      ? `Pickup: ${(plan.address ?? "").slice(0, MAX_LANDMARK)}`
      : [county, area, landmark].filter(Boolean).join(", ");

  /* SAFARICOM'S RECEIPT, when the callback or the status query supplied one, and
   * never anything else in its place. The store's own reference is not a receipt
   * and is not substituted: an owner reconciling against an M-Pesa statement who
   * reads a store reference under that label would look for a payment that does
   * not carry it. No receipt means no line. */
  const receipt = typeof record.receipt === "string" ? record.receipt.trim().slice(0, MAX_RECEIPT) : "";

  const lines = [
    ref,
    ...money,
    ...(receipt ? [`M-Pesa receipt: ${receipt}`] : []),
    ...itemLines,
    name,
    phone,
    delivery,
  ];

  /* The promo code only, never the amount off. */
  if (typeof record.promoCode === "string" && record.promoCode) {
    lines.push(`Promo: ${record.promoCode}`);
  }

  const time = formatEastAfricaTime(record.createdAt || record.settledAt || Date.now());
  lines.push(time);

  return lines.join("\n");
}

export function isProduction(env) {
  /* Exactly "production", set by the operator. See ENVIRONMENT in the header. */
  return env.ALERT_ENVIRONMENT === "production";
}

async function sendTelegram(env, reference, text) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      /* No preview card for the product links: the pictures are their own messages. */
      body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
    });
    if (!res.ok) {
      console.log(JSON.stringify({ at: "alert", reference, channel: "telegram", code: "http_error", status: res.status }));
    }
  } catch {
    /* Log without error message to avoid ever leaking bot token or URL */
    console.log(JSON.stringify({ at: "alert", reference, channel: "telegram", code: "network_error" }));
  }
}

/* The picture of what was bought, as its own message AFTER the text. The text has
 * already been sent and does not wait on this: a picture that cannot be fetched
 * (the host is down, Telegram refuses the file) costs the owner the picture and
 * nothing else. Telegram fetches the URL itself, so it has to be an absolute
 * address on the shop's own origin. */
async function sendTelegramPhoto(env, reference, photoUrl, caption) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption }),
    });
    if (!res.ok) {
      console.log(JSON.stringify({ at: "alert", reference, channel: "telegram", code: "photo_http_error", status: res.status }));
    }
  } catch {
    console.log(JSON.stringify({ at: "alert", reference, channel: "telegram", code: "photo_network_error" }));
  }
}

/* One picture per distinct line, at most three, each the chosen colour's own
 * image when it has one. The origin is configured and never taken from a
 * request; with none, there is no picture rather than a guessed address. */
export function alertPhotos(env, record) {
  const origin = siteOrigin(env);
  if (!origin) return [];

  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(record.items) ? record.items : []) {
    const src = imageFor(item.slug, item.colour);
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push({ url: `${origin}${src}`, caption: `${record.reference || ""} ${itemLabel(item)}`.trim() });
    if (out.length === MAX_PHOTOS) break;
  }
  return out;
}

async function sendEmail(env, reference, text, subject) {
  const apiKey = env.ALERT_EMAIL_API_KEY;
  const from = env.ALERT_EMAIL_FROM;
  const to = env.ALERT_EMAIL_TO;
  if (!apiKey || !from || !to) return;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "MomentAura/1.0",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
      }),
    });
    if (!res.ok) {
      console.log(JSON.stringify({ at: "alert", reference, channel: "email", code: "http_error", status: res.status }));
    }
  } catch {
    console.log(JSON.stringify({ at: "alert", reference, channel: "email", code: "network_error" }));
  }
}

export async function sendAlerts(env, record) {
  try {
    if (!isProduction(env)) return;

    const message = formatAlertMessage(record, env);
    const ref = record.reference || "";

    await Promise.allSettled([
      /* Text first, then the pictures, in one chain: a photo is only attempted
         once the message it illustrates has been sent. */
      sendTelegram(env, ref, message).then(async () => {
        for (const photo of alertPhotos(env, record)) {
          await sendTelegramPhoto(env, ref, photo.url, photo.caption);
        }
      }),
      /* "paid" alone means the whole total arrived, so a deposit order's subject
         says deposit. */
      sendEmail(env, ref, message, `Order ${ref} ${planOf(record).owing ? "deposit paid" : "paid"}`),
    ]);
  } catch {
    console.log(JSON.stringify({ at: "alert", reference: record.reference, code: "alert_failed" }));
  }
}
