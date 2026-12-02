import data from "../data/christmas.json";
import { buildDay } from "./campaign";
import { christmasState as stateOf } from "./christmas-state.js";
import { products } from "./products";

/* The Christmas order strip's two dates, read once at build and checked before
 * anything renders from them.
 *
 * Both are ISO dates in Nairobi time (EAT), or both are null. Null means the strip
 * renders nothing: a date nobody has supplied is not a date to print. Like
 * campaign.ts it throws rather than correcting, so a typo is a build that stops
 * and not a strip that quietly shows another day.
 *
 * The state is decided at build from buildDay(), the same EAT reading the holiday
 * offer uses (Nairobi has no daylight saving, so a fixed +3h is Africa/Nairobi).
 * scripts/rebuild-day.mjs calls the deploy hook the day after lastOrderOn, when
 * the strip goes from open to passed, and the day after deliveredBy, when it goes
 * to nothing, so neither change waits for anyone to touch the repo.
 */

export interface Christmas {
  /** Last day an order is taken, ISO date, or null. Orders paid through 23:59 EAT count. */
  lastOrderOn: string | null;
  /** The day a Nairobi order placed by lastOrderOn has arrived by, ISO date, or null. */
  deliveredBy: string | null;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isRealDate = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
};

const fail = (message: string): never => {
  throw new Error(`christmas.json: ${message}`);
};

const raw = data as unknown as Christmas;

if (raw.lastOrderOn !== null || raw.deliveredBy !== null) {
  if (!isRealDate(raw.lastOrderOn)) fail(`"lastOrderOn" is ${JSON.stringify(raw.lastOrderOn)} — a real ISO date like 2026-12-18, or both dates null.`);
  if (!isRealDate(raw.deliveredBy)) fail(`"deliveredBy" is ${JSON.stringify(raw.deliveredBy)} — a real ISO date like 2026-12-24, or both dates null.`);
  if (raw.lastOrderOn > raw.deliveredBy) fail(`"lastOrderOn" ${raw.lastOrderOn} is after "deliveredBy" ${raw.deliveredBy}.`);
}

export const christmas: Christmas = raw;

export { weekdayDate } from "./christmas-state.js";
export type { ChristmasState } from "./christmas-state.js";

/** True when at least one pajama set has stock above 0 at build. The strip's open
 *  state states a date a buyer can order by, so it needs something to order. */
export const pajamasInStock: boolean = products.some((p) => p.category === "pajamas" && p.stock > 0);

/** The strip's state today, in Nairobi, from the data file and the stock at build. */
export const christmasState = (today: string = buildDay()) => stateOf(christmas, today, pajamasInStock);
