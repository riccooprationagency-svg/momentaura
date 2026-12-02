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

/** @typedef {"none" | "open" | "closed"} ChristmasState */

/** none with null dates; open through lastOrderOn inclusive; closed the day after.
 *  @param {{ lastOrderOn: string | null, deliveredBy: string | null }} dates
 *  @param {string} today  ISO date in EAT
 *  @returns {ChristmasState} */
export const christmasState = (dates, today) => {
  if (dates.lastOrderOn === null || dates.deliveredBy === null) return "none";
  return today <= dates.lastOrderOn ? "open" : "closed";
};
