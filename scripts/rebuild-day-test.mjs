/**
 * Tests for scripts/rebuild-day.mjs, which decides whether the scheduled
 * rebuild calls the deploy hook. A wrong "no" leaves an expired offer on the
 * site with nothing failing anywhere, so it is a gate.
 *
 * The clock is passed in, so no case depends on the day it runs. The two runs of
 * the script itself use fixture files; the real campaign.json is never touched.
 *
 *   node scripts/rebuild-day-test.mjs
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { eatDay, flipReasons } from "./rebuild-day.mjs";
import { bannerVisible, checkChristmas, christmasState, pajamasInStock, weekdayDate } from "../src/lib/christmas-state.js";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "rebuild-day.mjs");

let failed = 0;
let passed = 0;
const check = (ok, label, detail = "") => {
  if (ok) {
    passed++;
    console.log(`  pass  ${label}`);
  } else {
    failed++;
    console.log(`  FAIL  ${label}${detail ? `  - ${detail}` : ""}`);
  }
};

/* The scheduled run: 21:07 UTC, which is 00:07 EAT on the following day. */
const run = (eatDate) => Date.parse(`${eatDate}T00:07:00+03:00`);
const at = (utc) => Date.parse(utc);

/* The reasons are compared, not just yes or no: a case that is true for two
   reasons would otherwise pass with the date arithmetic broken. */
const expect = (label, campaign, now, reasons) => {
  const got = flipReasons(campaign, now);
  check(JSON.stringify(got) === JSON.stringify(reasons), label, `got ${JSON.stringify(got)}`);
};

const NONE = { startsOn: null, endsOn: null };
const OFFER = { startsOn: "2026-12-01", endsOn: "2026-12-14" };
const START = ["startsOn is today"];
const AFTER = ["endsOn was yesterday"];

console.log("\n  rebuild-day.mjs - which days call the deploy hook\n");

expect("both dates null: no call", NONE, run("2026-12-01"), []);
expect("both dates null on 1 January: no call", NONE, run("2027-01-01"), []);
expect("startsOn today: call", OFFER, run("2026-12-01"), START);
expect("the day before startsOn: no call", OFFER, run("2026-11-30"), []);
expect("a date between: no call", OFFER, run("2026-12-07"), []);
expect("endsOn today: no call", OFFER, run("2026-12-14"), []);
expect("the day after endsOn: call", OFFER, run("2026-12-15"), AFTER);
expect("two days after endsOn: no call", OFFER, run("2026-12-16"), []);
expect("a one-day offer calls on its day", { startsOn: "2026-12-12", endsOn: "2026-12-12" }, run("2026-12-12"), START);

expect("1 January with dates set: call", OFFER, run("2027-01-01"), ["1 January"]);
expect("month boundary: ends 30 November, calls 1 December",
  { startsOn: "2026-11-01", endsOn: "2026-11-30" }, run("2026-12-01"), AFTER);
expect("year boundary: ends 31 December, calls 1 January",
  { startsOn: "2026-12-01", endsOn: "2026-12-31" }, run("2027-01-01"), ["endsOn was yesterday", "1 January"]);
expect("leap year: ends 28 February 2028, calls 29 February",
  { startsOn: "2028-02-01", endsOn: "2028-02-28" }, run("2028-02-29"), AFTER);
expect("common year: ends 28 February 2027, calls 1 March",
  { startsOn: "2027-02-01", endsOn: "2027-02-28" }, run("2027-03-01"), AFTER);

expect("21:30 UTC is already the next day in EAT: call", OFFER, at("2026-11-30T21:30:00Z"), START);
expect("20:59 UTC is still the old day in EAT: no call", OFFER, at("2026-11-30T20:59:59Z"), []);
expect("21:00 UTC is midnight in EAT: call", OFFER, at("2026-11-30T21:00:00Z"), START);
check(eatDay(at("2026-12-31T21:30:00Z")) === "2027-01-01", "21:30 UTC on 31 December is 1 January in EAT");

for (const [label, campaign] of [
  ["one date null", { startsOn: "2026-12-01", endsOn: null }],
  ["a day that does not exist", { startsOn: "2026-11-31", endsOn: "2026-12-14" }],
  ["a date key missing", { startsOn: "2026-12-01" }],
]) {
  let threw = false;
  try {
    flipReasons(campaign, run("2026-12-01"));
  } catch {
    threw = true;
  }
  check(threw, `${label} is an error, not "no flip today"`);
}

/* The Christmas strip shares the one scheduled rebuild: the day after lastOrderOn
   is a flip day, and both dates null never is. */
const XMAS_NONE = { lastOrderOn: null, deliveredBy: null };
const XMAS = { lastOrderOn: "2026-12-18", deliveredBy: "2026-12-24" };
const xmasExpect = (label, xmas, now, reasons, campaign = NONE) => {
  const got = flipReasons(campaign, now, xmas);
  check(JSON.stringify(got) === JSON.stringify(reasons), label, `got ${JSON.stringify(got)}`);
};
console.log("\n  christmas strip - rebuild days and render state\n");
xmasExpect("christmas null: no call", XMAS_NONE, run("2026-12-19"), []);
xmasExpect("christmas null on 1 January: no call", XMAS_NONE, run("2027-01-01"), []);
xmasExpect("lastOrderOn today: no call", XMAS, run("2026-12-18"), []);
xmasExpect("the day after lastOrderOn: call", XMAS, run("2026-12-19"), ["lastOrderOn was yesterday"]);
xmasExpect("two days after lastOrderOn: no call", XMAS, run("2026-12-20"), []);
xmasExpect("deliveredBy today: no call", XMAS, run("2026-12-24"), []);
xmasExpect("the day after deliveredBy: call", XMAS, run("2026-12-25"), ["deliveredBy was yesterday"]);
/* At the instant, not the label: the cron fires at 21:07 UTC, which is 00:07 in Nairobi. */
xmasExpect("18 December 23:59 Nairobi: no call", XMAS, at("2026-12-18T20:59:00Z"), []);
xmasExpect("19 December 00:00 Nairobi: call", XMAS, at("2026-12-18T21:00:00Z"), ["lastOrderOn was yesterday"]);
xmasExpect("19 December 00:07 Nairobi, the first cron: call", XMAS, at("2026-12-18T21:07:00Z"), ["lastOrderOn was yesterday"]);
xmasExpect("24 December 23:59 Nairobi: no call", XMAS, at("2026-12-24T20:59:00Z"), []);
xmasExpect("25 December 00:00 Nairobi: call", XMAS, at("2026-12-24T21:00:00Z"), ["deliveredBy was yesterday"]);
xmasExpect("25 December 00:19 Nairobi, the second cron: call", XMAS, at("2026-12-24T21:19:00Z"), ["deliveredBy was yesterday"]);
xmasExpect("1 January with christmas dates set: call", XMAS, run("2027-01-01"), ["1 January"]);
{
  let threw = false;
  try { flipReasons(NONE, run("2026-12-19"), { lastOrderOn: "2026-12-18", deliveredBy: null }); } catch { threw = true; }
  check(threw, "one christmas date null is an error, not \"no flip today\"");
}

/* The state the strip renders in. "today" is an EAT date string, as buildDay()
   supplies it. */
const state = (xmas, today, stocked = true) => christmasState(xmas, today, stocked);
check(state(XMAS_NONE, "2026-12-10") === "none", "null dates: the strip renders nothing");
check(state({ lastOrderOn: "2026-12-18", deliveredBy: null }, "2026-12-10") === "none", "one date null: the strip renders nothing");
check(state(XMAS, "2026-12-10") === "open", "before lastOrderOn: the strip renders open");
check(state(XMAS, "2026-12-18") === "open", "on lastOrderOn: still open");
check(state(XMAS, "2026-12-19") === "passed", "the day after lastOrderOn: passed");
check(state(XMAS, "2026-12-24") === "passed", "on deliveredBy: still passed");
check(state(XMAS, "2026-12-25") === "none", "the day after deliveredBy: nothing");
check(state(XMAS, "2027-01-02") === "none", "long after: nothing, not closed for good");
check(state(XMAS, "2026-12-10", false) === "none", "open day with no pajama set in stock: nothing");
check(state(XMAS, "2026-12-19", false) === "passed", "passed day with no stock: passed, the cut-off has still passed");
/* The same instant, through the build's own EAT reading: 21:00 UTC on 18 December
   is already 19 December in Nairobi, so the strip has passed then. */
check(state(XMAS, eatDay(at("2026-12-18T20:59:00Z"))) === "open", "20:59 UTC on lastOrderOn is still open in EAT");
check(state(XMAS, eatDay(at("2026-12-18T21:00:00Z"))) === "passed", "21:00 UTC on lastOrderOn is midnight in EAT: passed");
check(state(XMAS, eatDay(at("2026-12-24T20:59:00Z"))) === "passed", "24 December 23:59 in Nairobi: still passed");
check(state(XMAS, eatDay(at("2026-12-24T21:00:00Z"))) === "none", "25 December 00:00 in Nairobi: nothing");

/* The homepage banner: one rule, bannerVisible(), which the component and
   src/lib/banner.ts call and do not repeat. It shows through lastOrderOn while the
   banner's product has stock, and is gone the same morning the strip flips. It does
   not key off the strip's state: "none" there also means "after deliveredBy". */
const BANNER_STOCK = 20;
check(bannerVisible(XMAS_NONE, "2026-12-10", BANNER_STOCK) === false, "banner: dates null hides it");
check(bannerVisible({ lastOrderOn: "2026-12-18", deliveredBy: null }, "2026-12-10", BANNER_STOCK) === false, "banner: one date null hides it");
check(bannerVisible(XMAS, "2026-12-02", BANNER_STOCK) === true, "banner: well before lastOrderOn shows it");
check(bannerVisible(XMAS, eatDay(at("2026-12-18T20:59:00Z")), BANNER_STOCK) === true, "banner: 18 December 23:59 in Nairobi shows it");
check(bannerVisible(XMAS, eatDay(at("2026-12-18T21:00:00Z")), BANNER_STOCK) === false, "banner: 19 December 00:00 in Nairobi hides it");
check(bannerVisible(XMAS, "2026-12-24", BANNER_STOCK) === false, "banner: the passed window hides it, which is where it differs from the strip");
check(bannerVisible(XMAS, "2026-12-10", 0) === false, "banner: stock 0 hides it");
check(bannerVisible(XMAS, "2026-12-10", 1) === true, "banner: stock 1 shows it");
check(bannerVisible(XMAS, "2026-12-10", undefined) === false, "banner: a product not in the catalogue hides it");
check(bannerVisible(XMAS, "2026-12-10", null) === false, "banner: no stock figure hides it");
{
  /* The date test lives in one place. A copy of it in the component or in
     banner.ts is a second rule that can disagree with this one. */
  const here = dirname(fileURLToPath(import.meta.url));
  for (const file of ["src/components/ChristmasBanner.astro", "src/lib/banner.ts"]) {
    /* Comments may name the dates; code may not use them. */
    const text = readFileSync(join(here, "..", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*\/\/.*$/gm, "");
    check(!/lastOrderOn|deliveredBy|buildDay|new Date|Date\.now/.test(text), `banner: ${file} carries no date logic of its own`);
  }
}

/* The same validation the build runs, and the stock the open state depends on. */
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
check(throws(() => checkChristmas({ lastOrderOn: "2026-12-24", deliveredBy: "2026-12-18" })), "lastOrderOn after deliveredBy throws");
check(throws(() => checkChristmas({ lastOrderOn: "2026-12-18", deliveredBy: null })), "one date null throws");
check(throws(() => checkChristmas({ lastOrderOn: "2026-12-32", deliveredBy: "2026-12-24" })), "a day that does not exist throws");
check(!throws(() => checkChristmas(XMAS_NONE)), "both dates null is valid");
check(!throws(() => checkChristmas(XMAS)), "the real dates are valid");
check(throws(() => flipReasons(NONE, run("2026-12-19"), { lastOrderOn: "2026-12-24", deliveredBy: "2026-12-18" })), "the scheduled script rejects the same mistake");
const SET = (stock) => ({ category: "pajamas", stock });
check(pajamasInStock([SET(0), SET(0), SET(0)]) === false, "all three pajamas at stock 0: not in stock");
check(pajamasInStock([SET(0), SET(20), SET(0)]) === true, "one pajama set in stock: in stock");
check(pajamasInStock([SET(0), { category: "tees", stock: 20 }]) === false, "stock on another category does not count");
check(state(XMAS, "2026-12-10", pajamasInStock([SET(0), SET(0), SET(0)])) === "none", "all three pajamas at 0, before lastOrderOn: nothing");

/* Weekdays are computed. 18 December 2026 is a Friday, 24 December a Thursday. */
check(weekdayDate("2026-12-18") === "Friday 18 December", "weekday computed: 2026-12-18", weekdayDate("2026-12-18"));
check(weekdayDate("2026-12-24") === "Thursday 24 December", "weekday computed: 2026-12-24", weekdayDate("2026-12-24"));
check(weekdayDate("2027-01-01") === "Friday 1 January", "weekday computed: 2027-01-01, no zero pad", weekdayDate("2027-01-01"));

/* The script as the workflow runs it: what it prints, what it writes to
   GITHUB_OUTPUT, and how it exits. */
const dir = mkdtempSync(join(tmpdir(), "momentaura-rebuild-day-"));
try {
  const fixture = join(dir, "campaign.json");
  const output = join(dir, "output");
  const env = { ...process.env, GITHUB_OUTPUT: output };

  writeFileSync(fixture, JSON.stringify(NONE));
  writeFileSync(output, "");
  const said = execFileSync(process.execPath, [SCRIPT, fixture], { env, encoding: "utf8" }).trim();
  check(said === "no flip today", 'the script prints "no flip today" and exits 0', said);
  check(readFileSync(output, "utf8") === "flip=false\n", "the script writes flip=false for the workflow");

  /* Both dates are whatever today is when this runs, so this is a flip day on
     every date, across midnight EAT too: startsOn before it, the day after
     endsOn after it. */
  const today = eatDay(Date.now());
  writeFileSync(fixture, JSON.stringify({ startsOn: today, endsOn: today }));
  writeFileSync(output, "");
  execFileSync(process.execPath, [SCRIPT, fixture], { env, encoding: "utf8" });
  check(readFileSync(output, "utf8") === "flip=true\n", "the script writes flip=true on a flip day");

  writeFileSync(fixture, JSON.stringify({ startsOn: "soon", endsOn: null }));
  const bad = spawnSync(process.execPath, [SCRIPT, fixture], { env, encoding: "utf8" });
  check(bad.status === 1, "the script exits 1 on a date it cannot read", `status ${bad.status}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (failed) {
  console.log(`\n  ${failed} of ${passed + failed} checks FAILED.\n`);
  process.exit(1);
}
console.log(`\n  ${passed} checks pass.\n`);
