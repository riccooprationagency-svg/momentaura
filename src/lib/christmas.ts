import data from "../data/christmas.json";
import { buildDay } from "./campaign";
import { bannerVisible as visibleOn, checkChristmas, christmasState as stateOf, pajamasInStock as anyInStock } from "./christmas-state.js";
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

const raw = data as unknown as Christmas;

/* The checks live in christmas-state.js so scripts/rebuild-day-test.mjs can run them. */
checkChristmas(raw);

export const christmas: Christmas = raw;

export { weekdayDate } from "./christmas-state.js";
export type { ChristmasState } from "./christmas-state.js";

/** True when at least one pajama set has stock above 0 at build. The strip's open
 *  state states a date a buyer can order by, so it needs something to order. */
export const pajamasInStock: boolean = anyInStock(products);

/** The strip's state today, in Nairobi, from the data file and the stock at build. */
export const christmasState = (today: string = buildDay()) => stateOf(christmas, today, pajamasInStock);

/** Whether the homepage banner renders today, from the dates and the banner
 *  product's stock at build. The rule is in christmas-state.js. */
export const bannerVisible = (stock: number | null | undefined, today: string = buildDay()): boolean => visibleOn(christmas, today, stock);
