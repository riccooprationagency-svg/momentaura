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
