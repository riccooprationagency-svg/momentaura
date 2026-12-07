import { existsSync } from "node:fs";
import { join } from "node:path";
import data from "../data/site.json";
import { timingProblem } from "./timing.js";

/* The facts about the shop itself, as opposed to the things it sells.
 *
 * EVERY VALUE HERE IS null UNTIL A REAL ONE EXISTS, and that is the same rule
 * products.json follows: a null renders as an omission or as a stated absence,
 * never as a placeholder and never as a guess. "Nairobi and surrounds, KSh 300"
 * invented to fill a delivery table is the exact dishonesty this whole site is
 * built against — a buyer who is quoted a figure that turns out not to be real
 * has been given a reason to believe the rest of the page is also decorative.
 *
 * Nothing in here can be derived, looked up or reasoned out. Each one is a fact
 * only Ric holds, and each one is listed in GAPS below with the thing it blocks,
 * so the outstanding set is one list rather than a search through five pages.
 *
 * `dispatchFrom` is the exception that proves the rule: it is already true and
 * already stated across the site, because every product in products.json carries
 * dispatch "Nairobi".
 */

/* One delivery fee row. THE FEE TABLE EXISTS ONCE, HERE IN site.json, and is
 * read by three things that must never disagree: the /delivery table, the
 * county <select> on /checkout, and functions/api/_site.js, which is what the
 * server prices an order from. The form and the server speak in `key` and never
 * in `name`: a label is copy and can be reworded, a key is a contract.
 *
 * There is no arrival time on a zone. Ric states it per region, so it lives
 * in delivery.timings keyed by region, and a county takes its region's. */
export interface Zone {
  /** Stable machine key, e.g. "nairobi-cbd". The form posts it; the server prices by it. */
  key: string;
  /** The group it is listed under on /delivery and at checkout, e.g. "Central". */
  region: string;
  /** What a buyer would recognise as their area. */
  name: string;
  /** Integer KSh, per order rather than per item, like every other price in this repo. 0 is free. */
  cost: number;
}

export interface Site {
  /* Where an order is collected, and the till the balance of a deposit order is
   * paid to. `till` is null until the owner supplies it, and that one value is
   * what switches the deposit plan on: see depositOn(). */
  pickup?: {
    address: string;
    till: string | null;
  };
  /* The origin the site is served from, with scheme and no trailing slash —
   * "https://example.co.ke". It is the one fact here that cannot fail toward an
   * omission on the page alone: canonical URLs, the sitemap and Open Graph are
   * all absolute by specification, so a guessed value would not read as a
   * placeholder, it would read as a claim about where this site lives. A wrong
   * canonical points every page at somebody else's, and a sitemap of off-host
   * URLs is rejected whole. So it is null, and the three things that need it
   * are simply not emitted until it is real. */
  url: string | null;
  /* The path to the Open Graph preview image, rooted at the site — "/og.jpg".
   * A path rather than a URL, so it is made absolute from `url` in one place.
   *
   * Null, and the whole og:image tag is omitted rather than pointed at
   * something. There is no honest candidate today: every product renders light
   * with no photograph, and CLAUDE.md permits no stock, no supplier photo, no
   * AI and no blank mockup presented as a product. A preview card is worth
   * having and a dishonest one is not, so the card is title and description
   * until a real photograph exists. It lands with the photography. */
  ogImage: string | null;
  /** The Meta pixel / dataset ID, digits only, or null for no pixel. Loaded by cart.ts. */
  metaPixelId: string | null;
  owner: {
    /** The real name of the person who packs and sends the orders. */
    name: string | null;
    /** A real photograph of that person. No AI, no stock, no avatar. */
    photo: string | null;
    /** The part of Nairobi they work from. Specific enough to be checkable. */
    area: string | null;
  };
  contact: {
    /** A number that rings and is answered, written as a buyer would read it. */
    phone: string | null;
    /** The WhatsApp number, if it is a different one. */
    whatsapp: string | null;
    /** When a person is actually there, e.g. "Mon-Sat, 9am-6pm". */
    hours: string | null;
    email: {
      /** General questions. */
      general: string | null;
      /** Problems with an order already placed. */
      orders: string | null;
    };
  };
  /* The shop's own pages elsewhere. Optional as a block and null per value, and
   * a null renders as nothing: no link, and no empty footer nav. These are
   * pages that exist, not a way to reach a person, so nothing on Contact reads
   * them. */
  social?: {
    /** "https://www.facebook.com/..." exactly, no tracking parameters. */
    facebook: string | null;
    /** "https://www.instagram.com/..." exactly, no tracking parameters. */
    instagram: string | null;
  };
  delivery: {
    dispatchFrom: string | null;
    zones: Zone[];
    /* The messages a buyer is sent after paying, each by the channel Ric
     * named, or null for a message that is not sent. A null renders nothing:
     * no sentence on /delivery, none on the confirmation, and no line on
     * /privacy, which is where a promise to message a phone number has to be
     * matched by a statement that the number is used for it. */
    afterPayment?: {
      /** Sent when the payment is confirmed. */
      paid: Channel | null;
      /** Sent when an order going outside Nairobi leaves Nairobi. */
      leftNairobi: Channel | null;
      /** How soon after payment the first message comes, in Ric's words, or null for not stated. */
      within: string | null;
      /** What happens to a deposit when the buyer does not collect, in Ric's words. null until he decides, and a null renders nothing. */
      depositPolicy?: string | null;
    };
    /* When an order goes out. Ric's words; the build throws if the rule does
     * not mention the cut-off. Optional as a block, both-or-neither with
     * `timings`. */
    dispatch?: Dispatch;
    /** Arrival after dispatch per region, as the phrase after "Delivered": "1 to 2 working days after dispatch". */
    timings?: Record<string, string>;
    returnsWindowDays: number | null;
    returnsCondition: string | null;
  };
}

export interface Dispatch {
  /** "Monday to Saturday". */
  workingDays: string;
  /** 24-hour clock, "12:00". */
  cutOff: string;
  /** The whole rule as a buyer reads it. Must contain the cut-off. */
  rule: string;
}

export const site = data as Site;

if (site.metaPixelId !== null && !/^\d{10,20}$/.test(site.metaPixelId)) {
  throw new Error("site.json metaPixelId: digits only, or null");
}

/** A value is usable only if it is a real one. Empty strings are not. */
export const known = (value: unknown): boolean =>
  typeof value === "number"
    ? Number.isFinite(value)
    : Array.isArray(value)
      ? value.length > 0
      : typeof value === "string" && value.trim() !== "";

/* A malformed fee row fails the build rather than reaching a page. The server
 * drops a bad row on its own side as well (functions/api/_site.js), but the
 * table a buyer reads and the select they choose from are built here, and a fee
 * shown on /delivery that checkout then refuses is the same fact told two ways.
 * Same move products.ts makes for a hand-edited photo entry. */
{
  const seen = new Set<string>();
  for (const zone of site.delivery.zones) {
    const where = `site.json delivery.zones "${zone.key}"`;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(zone.key)) throw new Error(`${where}: key must be lower-case kebab`);
    if (seen.has(zone.key)) throw new Error(`${where}: duplicate key`);
    seen.add(zone.key);
    if (!known(zone.region) || !known(zone.name)) throw new Error(`${where}: region and name are required`);
    if (!Number.isInteger(zone.cost) || zone.cost < 0) throw new Error(`${where}: cost must be a whole number of KSh, 0 or more`);
  }
}

/* ---------- what a buyer is sent after paying ----------
 *
 * WhatsApp, and nothing else. It goes to the one number every order carries,
 * the phone the M-Pesa prompt went to. Email is refused because it is optional
 * at checkout: "an email is sent when the order is paid" would be a promise to
 * every buyer that the shop can only keep for some of them. SMS was allowed
 * once and removed: nobody said one is sent, and a channel the validator
 * accepts is a sentence the site is one edit away from printing.
 *
 * BOTH ARE null in site.json until code that sends the message exists. Setting
 * one is a claim that something sends it; on 19 November 2026 a paid order
 * showed both sentences and no message arrived. Safaricom's own M-Pesa SMS is
 * not one of these: the site does not send it, so it is not a channel here.
 *
 * `within` is Ric's own wording and goes through timingProblem() like every
 * delivery timing below.
 */
export type Channel = "WhatsApp";
const CHANNELS: readonly Channel[] = ["WhatsApp"];

{
  const after = site.delivery.afterPayment;
  if (after !== undefined) {
    for (const key of ["paid", "leftNairobi"] as const) {
      const value = after[key];
      if (value !== null && !CHANNELS.includes(value)) {
        throw new Error(`site.json delivery.afterPayment.${key} "${value}": must be ${CHANNELS.join(" or ")}, or null`);
      }
    }
    if (after.within !== null) {
      const where = `site.json delivery.afterPayment.within "${after.within}"`;
      const problem = timingProblem(after.within);
      if (problem !== null) throw new Error(`${where}: ${problem}`);
      if (after.paid === null) throw new Error(`${where}: times a message that is not sent`);
    }
  }
}

/* The sentences, built once so /delivery, the confirmation and /privacy say the
   same thing in the same words. Empty when no message is sent. */
export const afterPaymentLines = (): string[] => {
  const after = site.delivery.afterPayment;
  if (after === undefined) return [];
  const lines: string[] = [];
  if (after.paid !== null) {
    const when = known(after.within) ? `, within ${String(after.within).trim()} of the payment` : "";
    lines.push(`A WhatsApp message is sent to the phone number given at checkout when the payment is confirmed${when}.`);
  }
  if (after.leftNairobi !== null) {
    /* "a second" only when there is a first. */
    const which = after.paid !== null ? "a second" : "a";
    lines.push(`For an order going outside Nairobi, ${which} WhatsApp message is sent when it leaves Nairobi.`);
  }
  return lines;
};

/* ---------- when an order goes out, and when it arrives ----------
 *
 * Every word here is Ric's. The site states a RULE, not a date: a date depends
 * on the day the order is placed, so it cannot be written at build time, and
 * computing it in the browser or for the confirmation needs the cart script or
 * functions/, which this step does not touch.
 *
 * Timings are keyed by region, the same `region` every zone carries, and the
 * build throws on a region with no timing or a timing with no region. A fee
 * table that shows a county with no arrival time is exactly the gap this block
 * exists to close, and V18 checks the built pages for the same thing from the
 * outside. Nairobi CBD and Nairobi outside the CBD share the "Nairobi" entry
 * because Ric gave them the same answer; if they ever differ, the key moves to
 * the zone.
 */
{
  const d = site.delivery.dispatch;
  const t = site.delivery.timings;
  if ((d === undefined) !== (t === undefined)) {
    throw new Error(
      "site.json delivery.dispatch and delivery.timings: both or neither. A rule with no arrival times, " +
        "or arrival times with no rule, is half a promise"
    );
  }
  if (d !== undefined && t !== undefined) {
    for (const key of ["workingDays", "cutOff", "rule"] as const) {
      if (!known(d[key])) throw new Error(`site.json delivery.dispatch.${key}: required`);
      if (d[key].includes("!")) throw new Error(`site.json delivery.dispatch.${key}: carries an exclamation mark`);
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.cutOff)) {
      throw new Error(`site.json delivery.dispatch.cutOff "${d.cutOff}": a 24-hour time like 12:00`);
    }
    /* The cut-off is stated twice, once as a figure and once inside the rule.
       They are not allowed to disagree. */
    if (!d.rule.includes(d.cutOff)) throw new Error(`site.json delivery.dispatch.rule: does not mention the cut-off ${d.cutOff}`);
    const regions = new Set(site.delivery.zones.map((z) => z.region));
    for (const region of regions) {
      if (!(region in t)) throw new Error(`site.json delivery.timings: no timing for region "${region}"`);
    }
    for (const [region, text] of Object.entries(t)) {
      if (!regions.has(region)) throw new Error(`site.json delivery.timings "${region}": no zone is in this region`);
      const problem = timingProblem(text);
      if (problem !== null) throw new Error(`site.json delivery.timings "${region}" "${text}": ${problem}`);
    }
  }
}

/** The dispatch rule, or null while none is stated. */
export const dispatchRule = (): Dispatch | null => site.delivery.dispatch ?? null;

/** A region's arrival time as a sentence: "Delivered 1 to 2 working days after dispatch." */
export const timingFor = (region: string): string | null => {
  const text = site.delivery.timings?.[region];
  return known(text) ? `Delivered ${String(text).trim()}.` : null;
};

/** A region's arrival time as a docket value: the site.json phrase, capitalised,
 *  for the mono Arrives row on /delivery. timingFor() is the same fact as a
 *  sentence; both read the one key, so the row and the sentence cannot differ. */
export const arrivalFor = (region: string): string | null => {
  const text = site.delivery.timings?.[region];
  if (!known(text)) return null;
  const trimmed = String(text).trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
};

/** "A", "A and B", "A, B and C". */
export const listJoin = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/* ---------- the shop's pages elsewhere ----------
 *
 * Checked at build time, the same way the zones above and the phone numbers
 * below are, because the failure is invisible on the page: a link with
 * ?fbclid= or ?utm_source= on the end looks and works exactly like one
 * without, and it hands Facebook or whoever reads the analytics a record of
 * which visit came from where. /privacy says this site carries no tracking,
 * so a tracking parameter in the footer would make that page false. The build throws rather than stripping it, so the value in site.json
 * is the value on the page, character for character.
 */
const SOCIAL = {
  facebook: { host: "www.facebook.com", label: "MomentAura on Facebook" },
  instagram: { host: "www.instagram.com", label: "MomentAura on Instagram" },
} as const;

const socialHref = (network: keyof typeof SOCIAL, value: string): string => {
  const where = `site.json social.${network} "${value}"`;
  const { host } = SOCIAL[network];
  if (/fbclid|utm_/i.test(value)) throw new Error(`${where}: carries a tracking parameter (fbclid or utm_*). Remove it.`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${where}: is not a URL`);
  }
  if (url.protocol !== "https:") throw new Error(`${where}: must be https:`);
  if (url.hostname !== host) throw new Error(`${where}: host must be exactly ${host}`);
  if (url.username || url.password || url.port || url.hash) {
    throw new Error(`${where}: must not carry credentials, a port or a fragment`);
  }
  /* Facebook's profile.php addresses a page by ?id=, and that is the one query
     either network is allowed. Anything else is somebody's tracking. */
  const keys = [...url.searchParams.keys()];
  const allowed = network === "facebook" && keys.length === 1 && keys[0] === "id" && /^\d+$/.test(url.searchParams.get("id") ?? "");
  if (url.search !== "" && !allowed) {
    throw new Error(`${where}: query "${url.search}" is not allowed — only Facebook's ?id=<digits>`);
  }
  /* A URL the parser would rewrite is one the page would not print as written. */
  if (url.href !== value) throw new Error(`${where}: write it as ${url.href}`);
  return value;
};

/* Validated once, at module load, whether or not a page asks for them. */
const SOCIAL_LINKS: { network: keyof typeof SOCIAL; label: string; href: string }[] = (Object.keys(SOCIAL) as (keyof typeof SOCIAL)[]).flatMap(
  (network) => {
    const value = site.social?.[network] ?? null;
    if (value === null) return [];
    if (!known(value)) throw new Error(`site.json social.${network}: use null, not an empty value`);
    return [{ network, label: SOCIAL[network].label, href: socialHref(network, String(value)) }];
  }
);

/** The shop's Facebook and Instagram pages that are set, in that order. Empty when neither is. */
export const socialLinks = (): { network: keyof typeof SOCIAL; label: string; href: string }[] =>
  SOCIAL_LINKS.map((link) => ({ ...link }));

/** A fee as a buyer reads it. 0 is "Free", never "KSh 0", in a table or a label. */
export const feeText = (cost: number): string => (cost === 0 ? "Free" : `KSh ${cost.toLocaleString("en-KE")}`);

/** The fee span of a set of zones, from the figures feeText() prints:
 *  "KSh 250 to KSh 300", or one figure when every zone costs the same. */
export const feeRange = (zones: Zone[]): string => {
  const costs = zones.map((zone) => zone.cost);
  const low = Math.min(...costs);
  const high = Math.max(...costs);
  return low === high ? feeText(low) : `${feeText(low)} to ${feeText(high)}`;
};

/** The zones grouped by region, in the order site.json lists them. */
export const zonesByRegion = (): { region: string; zones: Zone[] }[] => {
  const groups = new Map<string, Zone[]>();
  for (const zone of site.delivery.zones) {
    groups.set(zone.region, [...(groups.get(zone.region) ?? []), zone]);
  }
  return [...groups].map(([region, zones]) => ({ region, zones }));
};

/* Regions that share a timing, in the order site.json first lists them. The
   checkout paragraph is built from this rather than from "Nairobi" and "other
   counties", so a region with a different answer gets its own sentence and no
   county is covered by a promise it was not given. */
export const timingGroups = (): { regions: string[]; sentence: string }[] => {
  const groups = new Map<string, string[]>();
  for (const { region } of zonesByRegion()) {
    const sentence = timingFor(region);
    if (sentence !== null) groups.set(sentence, [...(groups.get(sentence) ?? []), region]);
  }
  return [...groups].map(([sentence, regions]) => ({ regions, sentence }));
};

/** The cheapest zone, for DeliveryFrom's "Delivery is free in Nairobi CBD", or null with no zones. */
export const cheapestZone = (): Zone | null =>
  site.delivery.zones.reduce<Zone | null>((low, zone) => (low === null || zone.cost < low.cost ? zone : low), null);

/* What is still missing, what it blocks, and who can supply it.
 *
 * Derived from the data rather than written down twice, so this list cannot
 * claim something is present when it is null. The dev-only marker on each page
 * reads from the same source, and BUILD-ORDER section 10 points here rather than
 * keeping its own copy that would drift.
 */
export interface Gap {
  key: string;
  what: string;
  blocks: string;
}

const CANDIDATES: (Gap & { value: unknown })[] = [
  {
    key: "url",
    value: site.url,
    what: "the domain the site is served from, with scheme — https://example.co.ke",
    blocks:
      "the canonical link, Open Graph, sitemap.xml and robots.txt, and therefore " +
      "Search Console, which cannot verify a sitemap it cannot fetch",
  },
  {
    key: "ogImage",
    value: site.ogImage,
    what: "a real photograph for the link preview card, 1200x630",
    blocks:
      "og:image, and with it every WhatsApp, Facebook and X preview of this " +
      "site — which is the first thing most traffic sees of it",
  },
  {
    key: "owner.name",
    value: site.owner.name,
    what: "the real name of the person who packs and sends the orders",
    blocks: "the About page's first line, and the byline on Contact",
  },
  {
    key: "owner.photo",
    value: site.owner.photo,
    what: "a real photograph of that person — no AI, no stock, no avatar",
    blocks: "the About page's portrait",
  },
  {
    key: "owner.area",
    value: site.owner.area,
    what: "the part of Nairobi they work from, specific enough to be checkable",
    blocks: "the About page's location line",
  },
  {
    key: "contact.phone",
    value: site.contact.phone,
    what: "a number that rings and is answered",
    blocks:
      "the Contact page, OrderHelp on /order, /checkout and /track, and the phone " +
      "number CLAUDE.md requires on every error message the Functions write " +
      "(functions/api/_site.js REACH falls back to the contact page without it)",
  },
  {
    key: "contact.whatsapp",
    value: site.contact.whatsapp,
    what: "the WhatsApp number, if it differs from the phone",
    blocks: "the WhatsApp route on Contact",
  },
  {
    key: "contact.hours",
    value: site.contact.hours,
    what: "when a person is actually there",
    blocks: "the Contact page's hours line",
  },
  {
    key: "delivery.zones",
    value: site.delivery.zones,
    what: "the delivery fee per county, a whole number of KSh per order",
    blocks:
      "the Delivery page's fee table, the county choice at checkout, and every " +
      "order, because the server prices delivery from this list and refuses a " +
      "county that is not on it",
  },
  {
    key: "delivery.returnsWindowDays",
    value: site.delivery.returnsWindowDays,
    what: "how many days a buyer has to return something",
    blocks: "the Delivery page's returns section",
  },
  {
    key: "delivery.returnsCondition",
    value: site.delivery.returnsCondition,
    what: "what condition a returned item has to be in",
    blocks: "the Delivery page's returns section",
  },
];

/* A file in public/, by its site-rooted path ("/favicon.ico"), or null when no
   such file exists. Build time only. A <link> or <meta> naming a file that was
   never added is a 404 a browser or a link-preview crawler asks for on every
   page, so these references appear the day the file does and not before. */
export const publicFile = (path: string | null): string | null => {
  if (!known(path)) return null;
  const clean = String(path).trim();
  /* From the project root, not import.meta.url: Astro bundles this module
     into dist/ before running it, so a path relative to the module would
     resolve against the bundle. Builds always run from the root. */
  return existsSync(join(process.cwd(), "public", clean)) ? clean : null;
};

/* The origin, normalised, or null. Trailing slashes are stripped here rather
   than at each of the four call sites, because a sitemap of "//about" URLs is
   the kind of thing that builds clean and is found by a crawler. */
export const origin = (): string | null => {
  if (!known(site.url)) return null;
  return String(site.url).trim().replace(/\/+$/, "");
};

/** An absolute URL for a path, or null while the domain is unknown. */
export const absolute = (path: string): string | null => {
  const base = origin();
  return base === null ? null : `${base}${path}`;
};

/* ---------- reaching a person ----------
 *
 * EVERY tel:, mailto: and wa.me link on the site is built here, from the values
 * above, and nowhere else. The number, the address and the shape of the
 * prefilled WhatsApp text each live in exactly one place, so a changed number
 * is one edit in site.json and a changed campaign format is one edit below.
 *
 * These throw at build time on a missing value rather than returning an empty
 * href. A page that composes a contact link is claiming there is a way to reach
 * a person, and `tel:` with nothing after it is that claim failing silently.
 */

const required = (value: string | null, key: string): string => {
  if (!known(value)) throw new Error(`site.json ${key} is required by a contact link`);
  return String(value).trim();
};

/* A Kenyan mobile number as written locally, "0753 181 901", to its
   international form "+254753181901". Strict, because a malformed number in a
   tel: href dials something else. */
const international = (local: string, key: string): string => {
  const digits = local.replace(/\D/g, "");
  if (!/^0[17]\d{8}$/.test(digits)) {
    throw new Error(`site.json ${key} "${local}" is not a Kenyan mobile number like 0712 345 678`);
  }
  return `+254${digits.slice(1)}`;
};

/** The phone number as a buyer reads it: "0753 181 901". */
export const phoneDisplay = (): string => required(site.contact.phone, "contact.phone");

/** The phone number in E.164: "+254753181901". */
export const phoneE164 = (): string => international(phoneDisplay(), "contact.phone");

export const telHref = (): string => `tel:${phoneE164()}`;

/** The WhatsApp number as a buyer reads it. */
export const whatsappDisplay = (): string => required(site.contact.whatsapp, "contact.whatsapp");

export const email = (which: "general" | "orders"): string =>
  required(site.contact.email[which], `contact.email.${which}`);

/* The address split after "@", for a <wbr> between the halves. At 390px the
   longer address does not fit on one line, and a break the browser picks for
   itself lands mid-domain ("co" / ".ke"), which reads as a different address. */
export const emailParts = (which: "general" | "orders"): [string, string] => {
  const [local, domain] = email(which).split("@");
  return [`${local}@`, domain];
};

export const mailtoHref = (which: "general" | "orders"): string => `mailto:${email(which)}`;

/* Where on the site a conversation started. The code is in the prefilled text,
   visible to the buyer and editable before sending, so it is a label rather
   than a tracker: nothing reaches WhatsApp until they tap, and nothing on this
   site records that they did. */
export type WhatsappSource =
  | "WEB-CONTACT"
  | "WEB-FOOTER"
  | "WEB-DELIVERY"
  | "WEB-ORDER"
  | "WEB-CHECKOUT"
  | "WEB-TRACK";

/**
 * A wa.me link with the campaign code in the prefilled text.
 *
 *   whatsappHref("WEB-FOOTER")
 *     -> "Hi MomentAura — WEB-FOOTER"
 *   whatsappHref({ slug: "crew-tee", name: "Crew tee" })
 *     -> "Hi MomentAura, a question about the Crew tee — WEB-PRODUCT-crew-tee"
 */
export const whatsappHref = (source: WhatsappSource | { slug: string; name: string }): string => {
  const number = international(whatsappDisplay(), "contact.whatsapp").slice(1);
  const text =
    typeof source === "string"
      ? `Hi MomentAura — ${source}`
      : `Hi MomentAura, a question about the ${source.name} — WEB-PRODUCT-${source.slug}`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
};

/* The one structured-data block the site emits. Organization and a single
   customer-service contact point, and nothing else: no Product, no Offer, no
   review markup. Every product is sold out and has no photograph, and schema
   that a search engine renders as a rich result is a claim like any other. */
export const organizationLd = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "MomentAura",
  /* The same origin the canonical, og:url, sitemap and robots.txt use, so the
     five cannot disagree. Omitted, not required, when site.json `url` is null:
     every other absolute URL on the site omits itself in that mode, and a build
     that threw here would make the domain a precondition for building at all.
     V4's allowlist permits `url` without requiring it. */
  ...(origin() === null ? {} : { url: origin() as string }),
  contactPoint: {
    "@type": "ContactPoint",
    telephone: phoneE164(),
    email: email("general"),
    contactType: "customer service",
    areaServed: "KE",
  },
});

export const GAPS: Gap[] =CANDIDATES.filter((c) => !known(c.value)).map(
  ({ key, what, blocks }) => ({ key, what, blocks })
);

/* ---------- the pick-up and drop-off point ----------
 *
 * ONE COPY OF THE ADDRESS. /delivery and /contact both render PickupDocket,
 * which reads this and nothing else, so the two pages cannot differ. Every
 * value is Ric's and nothing is derived: no street, estate, landmark, map or
 * time exists here that he did not give. null is an omission on the page.
 *
 * The phone number is not repeated here. It is phoneDisplay(), the one that
 * rings, so the docket cannot carry a second number that drifts.
 *
 * `hours` is a string and is never parsed. It is null until someone is
 * actually there at stated times; a page that states the address and no hours
 * claims nothing about when anyone is in.
 */
export interface Pickup {
  label: string;
  building: string;
  floor: string;
  room: string;
  landmark: string;
  area: string | null;
  hours: string | null;
  mapUrl: string | null;
}

export const PICKUP: Pickup = {
  label: "Pick-up and drop-off",
  building: "Agro House",
  floor: "First floor",
  room: "Room 20",
  landmark: "Opposite Afya Centre",
  area: null,
  hours: null,
  mapUrl: null,
};

{
  for (const [field, value] of Object.entries(PICKUP)) {
    const where = `PICKUP.${field}`;
    if (value === null) continue;
    if (typeof value !== "string" || value.trim() === "" || value !== value.trim()) {
      throw new Error(`${where}: must be a non-empty trimmed string, or null`);
    }
    if (value.includes("!")) throw new Error(`${where}: carries an exclamation mark`);
  }
  if (PICKUP.mapUrl !== null && !PICKUP.mapUrl.startsWith("https://")) {
    throw new Error("PICKUP.mapUrl: must start with https://");
  }
}

/** The docket rows, in order, with absent fields left out. Phone is last. */
export const pickupRows = (): { label: string; value: string }[] => [
  { label: "Where", value: `${PICKUP.building}, ${PICKUP.floor}, ${PICKUP.room}` },
  { label: "Landmark", value: PICKUP.landmark },
  ...(PICKUP.area === null ? [] : [{ label: "Area", value: PICKUP.area }]),
  ...(PICKUP.hours === null ? [] : [{ label: "Hours", value: PICKUP.hours }]),
  { label: "Phone", value: phoneDisplay() },
];

/* ---------- collecting an order, and paying half now ----------
 *
 * `pickup.address` is the one string every surface prints and the server stores
 * on a pickup order. It is checked against the pick-up docket above, which
 * prints the same place as separate rows on /delivery and /contact: two copies
 * of an address that drift apart are a buyer sent to the wrong door, so the build
 * refuses a disagreement rather than trusting two files to stay in step.
 *
 * TWO VALUES SWITCH THE DEPOSIT PLAN ON: `pickup.till` and
 * `delivery.afterPayment.depositPolicy`. While either is null the checkout does
 * not offer "pay half now" and the server refuses it, and the build refuses a till
 * with no policy (below), so the plan can never open with its terms unstated.
 * A till is digits only, five to seven of them, so a number typed with a space or
 * a letter stops the build instead of reaching a buyer's phone as an instruction.
 *
 * `afterPayment.depositPolicy` is what happens to a deposit that is never
 * collected. The owner has not decided, so it is null, and a null renders
 * nothing: a sentence about refunds or forfeits that nobody has agreed to is a
 * promise the shop has not made.
 */
export const TILL = /^\d{5,7}$/;

export const pickupAddress = (): string => {
  const address = site.pickup?.address;
  if (typeof address !== "string" || address.trim() === "" || address !== address.trim()) {
    throw new Error("site.json pickup.address: required, a trimmed non-empty string");
  }
  return address;
};

/** The till number, or null while there is none. */
export const pickupTill = (): string | null => {
  const till = site.pickup?.till ?? null;
  if (till === null) return null;
  if (typeof till !== "string" || !TILL.test(till)) {
    throw new Error(`site.json pickup.till "${till}": five to seven digits, or null`);
  }
  return till;
};

/** Whether the deposit plan is offered: pickup.till AND afterPayment.depositPolicy are both set. */
export const depositOn = (): boolean => pickupTill() !== null && depositPolicy() !== null;

/** What happens to an uncollected deposit, or null while undecided. Print only when non-null. */
export const depositPolicy = (): string | null => {
  const policy = site.delivery.afterPayment?.depositPolicy ?? null;
  if (policy === null) return null;
  if (typeof policy !== "string" || policy.trim() === "" || policy.includes("!")) {
    throw new Error("site.json delivery.afterPayment.depositPolicy: a sentence with no exclamation mark, or null");
  }
  return policy.trim();
};

{
  const where = `${PICKUP.building}, ${PICKUP.floor}, ${PICKUP.room}. ${PICKUP.landmark}.`;
  if (pickupAddress() !== where) {
    throw new Error(`site.json pickup.address "${pickupAddress()}" disagrees with the pick-up docket "${where}"`);
  }
  pickupTill();
  depositPolicy();
  /* TWO VALUES TURN THE DEPOSIT PLAN ON, and the build refuses one without the
     other. A till is an instruction to pay half now and the rest at a till; what
     happens to that half when the buyer never collects is the one question a
     suspicious buyer asks first, and the owner has not answered it. Setting
     pickup.till while delivery.afterPayment.depositPolicy is null would open the
     plan with the answer missing, so it stops the build. */
  if (pickupTill() !== null && depositPolicy() === null) {
    throw new Error(
      "site.json pickup.till is set but delivery.afterPayment.depositPolicy is null: the deposit plan needs " +
        "both. State what happens to a deposit that is not collected, or leave the till null"
    );
  }
}
