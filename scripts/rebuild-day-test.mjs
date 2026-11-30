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
