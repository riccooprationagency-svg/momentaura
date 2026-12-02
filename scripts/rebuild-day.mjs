/**
 * Is today a day the built site changes? Read by
 * .github/workflows/scheduled-rebuild.yml, which calls the Cloudflare Pages
 * deploy hook only when this says so.
 *
 * The build reads the date once (campaignLive in src/lib/campaign.ts), so the
 * campaign switches on and off only when something rebuilds. The days that need
 * a rebuild, all in Nairobi time (EAT, UTC+3):
 *
 *   startsOn          the offer appears
 *   the day after     the offer goes. endsOn itself is still live, so no call
 *   endsOn
 *   1 January         the footer year
 *
 * The Christmas strip (src/data/christmas.json) adds two more: the day after
 * lastOrderOn, when it goes from open to passed, and the day after deliveredBy,
 * when it goes to nothing. It is read the same way, so there is one scheduled
 * rebuild and not two.
 *
 * With both dates null it is never a flip day, 1 January included.
 *
 * Prints the reasons, or "no flip today", and exits 0 either way. A date it
 * cannot read exits 1: "no flip today" would hide it.
 *
 *   node scripts/rebuild-day.mjs [path/to/campaign.json] [path/to/christmas.json]
 */

import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data");
const CAMPAIGN = join(DATA, "campaign.json");
const CHRISTMAS = join(DATA, "christmas.json");

/** Today in Nairobi at the instant `now` (milliseconds). The same reading as
 *  buildDay() in src/lib/campaign.ts, which a plain script cannot import; the
 *  two change together. */
export const eatDay = (now) => new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const dayAfter = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const isRealDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

/** Why today needs a rebuild. An empty list means it does not. */
export function flipReasons({ startsOn, endsOn }, now, xmas = { lastOrderOn: null, deliveredBy: null }) {
  const today = eatDay(now);
  const reasons = [];
  if (!(startsOn === null && endsOn === null)) {
    for (const [key, value] of Object.entries({ startsOn, endsOn })) {
      if (!isRealDate(value)) {
        throw new Error(`campaign.json: "${key}" is ${JSON.stringify(value)}. Both dates are real ISO dates, or both are null.`);
      }
    }
    if (today === startsOn) reasons.push("startsOn is today");
    if (today === dayAfter(endsOn)) reasons.push("endsOn was yesterday");
  }
  const { lastOrderOn, deliveredBy } = xmas;
  const xmasSet = !(lastOrderOn === null && deliveredBy === null);
  if (xmasSet) {
    for (const [key, value] of Object.entries({ lastOrderOn, deliveredBy })) {
      if (!isRealDate(value)) {
        throw new Error(`christmas.json: "${key}" is ${JSON.stringify(value)}. Both dates are real ISO dates, or both are null.`);
      }
    }
    if (today === dayAfter(lastOrderOn)) reasons.push("lastOrderOn was yesterday");
    if (today === dayAfter(deliveredBy)) reasons.push("deliveredBy was yesterday");
  }
  /* 1 January only when some date is set, as before. */
  const anySet = !(startsOn === null && endsOn === null) || xmasSet;
  if (anySet && today.endsWith("-01-01")) reasons.push("1 January");
  return reasons;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const now = Date.now();
  const reasons = flipReasons(
    JSON.parse(readFileSync(process.argv[2] ?? CAMPAIGN, "utf8")),
    now,
    JSON.parse(readFileSync(process.argv[3] ?? CHRISTMAS, "utf8"))
  );
  console.log(reasons.length ? `flip day ${eatDay(now)} (EAT): ${reasons.join(", ")}` : "no flip today");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `flip=${reasons.length > 0}\n`);
}
