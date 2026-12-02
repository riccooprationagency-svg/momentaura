/* The Christmas strip's date logic, with no imports so scripts/rebuild-day-test.mjs
 * can run it under plain Node. src/lib/christmas.ts binds it to christmas.json and
 * to the build's EAT date. */

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Friday 18 December". The weekday is computed from the date, never typed.
 *  @param {string} iso */
export const weekdayDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS[day.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** @param {unknown} value */
const isRealDate = (value) => {
  if (typeof value !== "string") return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
};

/** Both dates real ISO dates in order, or both null. Throws rather than correcting,
 *  so a typo is a build that stops and not a strip that shows another day. Used by
 *  the build (src/lib/christmas.ts) and by scripts/rebuild-day.mjs.
 *  @param {{ lastOrderOn?: unknown, deliveredBy?: unknown }} dates */
export const checkChristmas = (dates) => {
  const { lastOrderOn, deliveredBy } = dates;
  if (lastOrderOn === null && deliveredBy === null) return;
  const fail = (/** @type {string} */ message) => {
    throw new Error(`christmas.json: ${message}`);
  };
  if (!isRealDate(lastOrderOn)) fail(`"lastOrderOn" is ${JSON.stringify(lastOrderOn)} — a real ISO date like 2026-12-18, or both dates null.`);
  if (!isRealDate(deliveredBy)) fail(`"deliveredBy" is ${JSON.stringify(deliveredBy)} — a real ISO date like 2026-12-24, or both dates null.`);
  if (/** @type {string} */ (lastOrderOn) > /** @type {string} */ (deliveredBy)) fail(`"lastOrderOn" ${lastOrderOn} is after "deliveredBy" ${deliveredBy}.`);
};

/** True when at least one pajama set has stock above 0 at build. The strip's open
 *  state states a date a buyer can order by, so it needs something to order.
 *  @param {{ category: string, stock: number }[]} items */
export const pajamasInStock = (items) => items.some((p) => p.category === "pajamas" && p.stock > 0);

/** @typedef {"none" | "open" | "passed"} ChristmasState */

/** The strip's three states, from the data and the EAT date.
 *
 *  open    today is on or before lastOrderOn, and at least one pajama set is in
 *          stock. With none in stock there is nothing to order by that date, so
 *          the strip says nothing rather than something untrue.
 *  passed  after lastOrderOn, through deliveredBy inclusive.
 *  none    null dates, or after deliveredBy.
 *
 *  @param {{ lastOrderOn: string | null, deliveredBy: string | null }} dates
 *  @param {string} today  ISO date in EAT
 *  @param {boolean} stocked  at least one pajama product has stock above 0 at build
 *  @returns {ChristmasState} */
export const christmasState = (dates, today, stocked) => {
  if (dates.lastOrderOn === null || dates.deliveredBy === null) return "none";
  if (today > dates.deliveredBy) return "none";
  if (today <= dates.lastOrderOn) return stocked ? "open" : "none";
  return "passed";
};

/** The homepage banner's visibility, one rule in one place. It shows only while
 *  the strip could still say "order by": both dates set and today on or before
 *  lastOrderOn, and only while the banner's product has stock above 0 at build.
 *  It does not key off christmasState(): "none" there also means "after
 *  deliveredBy", and the banner has no use for the passed window. With
 *  lastOrderOn 2026-12-18 it shows through 18 December and is gone on 19
 *  December, the morning scripts/rebuild-day.mjs already rebuilds for the strip.
 *
 *  @param {{ lastOrderOn: string | null, deliveredBy: string | null }} dates
 *  @param {string} today  ISO date in EAT
 *  @param {number | null | undefined} stock  the banner product's stock, null or undefined when it is not in the catalogue
 *  @returns {boolean} */
export const bannerVisible = (dates, today, stock) =>
  dates.lastOrderOn !== null &&
  dates.deliveredBy !== null &&
  today <= dates.lastOrderOn &&
  typeof stock === "number" &&
  stock > 0;
