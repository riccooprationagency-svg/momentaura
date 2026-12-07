#!/usr/bin/env node
/* Constraint gate. Wraps the checks from the step 1 verification plan that can
 * run without a browser.
 *
 *   V1  dependency surface — Astro at runtime, one named pinned build tool
 *   V2  no raw hex outside tokens.css
 *   V3  the accent appears only at its two sanctioned sites, by selector
 *   V4  build output shape, the one script, and page weight
 *   V6  banned constructs
 *   V8  the closed stamp is contained to the docket
 *   V8b at most one Seal fill on any rendered page
 *   V9  every reachable text-on-surface pairing has a contrast.mjs row
 *   V10 tag-specific attributes derive from the condition that picks the tag
 *   V10b the rendered elements in dist/ carry only their own attributes
 *   V12 no internal link in dist/ goes nowhere
 *   V13 the sitemap, the canonicals and robots.txt agree with dist/
 *   V13b a note while the built site carries a site-wide noindex
 *   V14 images: reserved space, resolvable URLs, and a 200KB ceiling
 *   V15 Facebook and Instagram links match site.json, no tracking parameters
 *   V16 every category is declared, and every category page has a product card
 *   V17 a product page's thumbnail strip switches with no script
 *   V18 every delivery region states an arrival time, and /checkout names them all
 *   V21 a test product never reaches the sitemap or any listing, and is noindex and not in robots.txt
 *   V22 the deposit plan is offered on /checkout exactly when site.json pickup.till AND afterPayment.depositPolicy are set
 *   V23 a browser without :has() sees a neutral line on /order-received and /track, never a dispatch or collection claim
 *   V24 no unlisted product is in the sitemap
 *   V25 no product name carries a banned word
 *   V26 the campaign switches off the day after endsOn
 *   V27 a photograph has all three widths; a render has exactly the widths it records;
 *       the Christmas banner has 800 and 1200 in both formats and nothing else
 *
 * V2 and V3 guard the constraint CLAUDE.md calls the single most important in
 * the file, and the one most likely to erode silently: the accent means "you
 * can check this" and nothing else. Erosion is invisible — no test fails, the
 * build passes, the page looks fine, and the signal quietly stops meaning
 * anything. That is exactly the kind of rule that has to run without anyone
 * remembering to run it.
 *
 * Zero dependencies. Exits non-zero on any failure.
 *
 *   node scripts/verify.mjs
 */

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, extname, basename } from "node:path";
import { timingProblem } from "../src/lib/timing.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const DIST = join(ROOT, "dist");
const TOKENS = join(SRC, "styles", "tokens.css");

const SCANNED = new Set([".css", ".astro", ".js", ".mjs", ".ts", ".html", ".json"]);

const failures = [];

/* Products flagged `test: true` in products.json. Read here, at the top, because V13
   and V21 both ask about them and a constant used before it is declared is a crash. */
const PRODUCT_DATA = JSON.parse(readFileSync(join(ROOT, "src", "data", "products.json"), "utf8"));
const TEST_SLUGS = PRODUCT_DATA.filter((p) => p.test === true).map((p) => p.slug);

/* "Listed" restated for a script that cannot import a .ts module: the definition
   is isListed in src/lib/products.ts, which is the source of truth, and the two
   change together. V13, V19 and V24 all read this one copy. */
const isListedData = (p) => Array.isArray(p.photos) && p.photos.length > 0 && p.test !== true;
const UNLISTED_SLUGS = PRODUCT_DATA.filter((p) => !isListedData(p)).map((p) => p.slug);
const notes = [];
const fail = (check, msg) => failures.push(`${check}  ${msg}`);
const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

function walkAll(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkAll(full, out);
    else out.push(full);
  }
  return out;
}

// Text files worth reading. Everything else — fonts, images — is weighed, not read.
const walk = (dir) => walkAll(dir).filter((f) => SCANNED.has(extname(f)));

// Blanks comments out in place rather than deleting them, so every reported
// line number still matches the real file. Collapsing a multi-line comment
// shifts every line after it and points you at the wrong place.
const blank = (m) => m.replace(/[^\n]/g, " ");
const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/<!--[\s\S]*?-->/g, blank);

// Block comments plus // line comments. Any check that looks for a word rather
// than a CSS property needs this: a frontmatter comment explaining that zero
// stock renders as a stamp contains the word "stamp", and a gate that counts it
// is a gate reporting a violation that is not there. A false positive is worse
// than no check, because it trains people to ignore the thing.
// The :// guard leaves URLs alone.
const stripAllComments = (s) =>
  stripComments(s)
    .split(/\r?\n/)
    .map((l) => (l.includes("://") ? l : l.replace(/\/\/.*$/, "")))
    .join("\n");

const sourceFiles = walk(SRC).filter((f) => f !== TOKENS);

/* ---------- V1 — dependency surface ----------
 *
 * ---------- RUNTIME: ASTRO, AND NOTHING ELSE ----------
 *
 * Unchanged, and this is the half that matters. Nothing the browser loads has
 * ever been permitted here and nothing is going to be. It is what keeps the
 * shipped bundle at zero JavaScript beyond the cart: V4 counts the one script
 * and holds it to a budget, but V4 only ever gets to count one file because
 * this list has one name on it. A runtime dependency is how a site acquires a
 * second bundle, and it is not on the table.
 *
 * ---------- BUILD TIME: SHARP ONLY, PINNED ----------
 *
 * One name, at an exact version rather than a range, used by scripts/images.mjs
 * and by nothing else. It never reaches a browser: it runs at a keyboard to
 * produce AVIF and WebP at three widths from one 3:4 crop, and the renditions it
 * writes are committed to public/img/. `npm run build` never imports it, and a
 * deploy from a tree installed with --omit=dev emits byte-identical output.
 *
 * Pinned because it decides what a photograph looks like. A caret range lets a
 * future install change the encoder, and the same source frame through a
 * different libvips is different bytes at a different size — a silent change to
 * the thing this repo is most careful about. The check below asserts the pin, so
 * "pinned" is a fact rather than a sentence in a comment.
 *
 * ---------- WHY DECLARED, WHEN IT WAS ALREADY REACHABLE ----------
 *
 * Astro carries sharp in its own optionalDependencies, so `import "sharp"` worked
 * in this tree before anything was added to package.json. Borrowing it would have
 * kept this check reading "astro and nothing else" while the image pipeline
 * depended on a package nothing here declares, that Astro chose the version of,
 * that Astro could drop in a minor release, and that is marked optional — so a
 * tree where the install skipped it is a valid tree and nothing would have said
 * so until an encode produced different bytes.
 *
 * That is a gate reporting a state it cannot see, which is the one failure this
 * repo keeps finding and fixing. V3 counted accent references until a count of
 * two would have accepted any two. V9 stopped maintaining PAIRINGS by memory
 * after four tokens shipped unmeasured behind a comment claiming otherwise. V11
 * exists because CLAUDE.md printed two hex values the source contradicted. Three
 * corrections, one shape: the report was confident about something it had no way
 * to check. A borrowed sharp would have been the fourth, and it is not being
 * introduced on purpose.
 *
 * ---------- THE COST, STATED ----------
 *
 * This check used to assert an absence — "no devDependencies at all" — which
 * needs no judgement. It now holds a list, which is a budget, and a budget nobody
 * counts becomes a comment. Same move V4 made at step 7 when the cart arrived,
 * and it carries the same obligation: the loosening has to buy something, and the
 * argument has to live in the file rather than in someone's memory.
 *
 * WHAT IT BOUGHT: AVIF and WebP at three widths from one centred 3:4 crop,
 * generated by a script that refuses to upscale, refuses to invent alt text and
 * refuses to write a file over 200KB — rather than by a person remembering six
 * files per photograph. The alternative on the table was processing images by
 * hand outside the repo, which keeps this check an absence and turns "one crop,
 * one light, one angle, across every product" from something code enforces into
 * something someone recalls.
 *
 * WHAT IT COST: the sentence above stopped being true as written. "astro and
 * nothing else" is now "astro at runtime, one named tool at build time", and
 * every future reader has to hold two rules instead of one.
 *
 * ---------- ADDING A SECOND NAME ----------
 *
 * The next name argues its case HERE, in this comment, with what it buys and what
 * it costs, in the commit that adds it. An allow-list of one is still a gate. One
 * that grows without an argument each time is a comment.
 *
 * It is a list and not `dev.length <= 1` for that reason: a count accepts any one
 * package and would let a swap happen silently. A name has to be typed here on
 * purpose, which is the same argument V3 makes about pinning the accent to named
 * selectors rather than to a count of two.
 */

{
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const deps = Object.keys(pkg.dependencies ?? {});
  const dev = Object.keys(pkg.devDependencies ?? {});

  // Runtime: astro and nothing else. Unmoved, and the half that matters.
  const extra = deps.filter((d) => d !== "astro");
  if (extra.length) {
    fail("V1", `unexpected runtime dependencies: ${extra.join(", ")}`);
    fail("V1", "  Nothing the browser loads has ever been permitted here. This is what keeps");
    fail("V1", "  the shipped output at one script — V4 can only count one file because this");
    fail("V1", "  list has one name on it.");
  }

  // Build time: exactly the names below, each argued in the comment above, each
  // at an exact version.
  const DEV_ALLOWED = new Map([["sharp", "0.35.4"]]);

  const unnamed = dev.filter((d) => !DEV_ALLOWED.has(d));
  if (unnamed.length) {
    fail("V1", `undeclared devDependencies: ${unnamed.join(", ")}`);
    fail("V1", `  Permitted: ${[...DEV_ALLOWED.keys()].join(", ")}. A new one is a decision, not an install.`);
    fail("V1", "  Add it to DEV_ALLOWED with its argument in the comment above — what it buys");
    fail("V1", "  and what it costs — or drop it. An allow-list that grows without an argument");
    fail("V1", "  each time is a comment.");
  }

  // The list is not a wish. A name nobody installed is a rule about nothing, and
  // it would sit here inviting the next package to join it.
  const missing = [...DEV_ALLOWED.keys()].filter((d) => !dev.includes(d));
  if (missing.length) {
    fail("V1", `DEV_ALLOWED names ${missing.join(", ")}, which package.json does not carry`);
    fail("V1", "  Remove the name and its argument. A permission nothing uses only ever grows.");
  }

  // Pinned, not ranged. A caret on an image encoder lets a future install change
  // what a photograph looks like without anything here saying so.
  for (const [name, pin] of DEV_ALLOWED) {
    const declared = pkg.devDependencies?.[name];
    if (declared === undefined) continue;
    if (declared !== pin) {
      fail("V1", `devDependency ${name} is declared "${declared}", expected the exact pin "${pin}"`);
      fail("V1", "  A range lets an install change the encoder, and the same source frame through");
      fail("V1", "  a different libvips is different bytes at a different size. Pin it, or change");
      fail("V1", "  the pin here on purpose.");
    }
  }

  const shown = dev.map((d) => `${d}@${pkg.devDependencies[d]}`).join(", ");
  console.log(`  V1  dependencies      runtime: ${deps.join(", ") || "(none)"}${dev.length ? `  |  build: ${shown}` : ""}`);
}

/* ---------- V2 — no raw hex outside tokens.css ---------- */

{
  let hits = 0;
  for (const file of sourceFiles) {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        // Length must look like a colour. #abcd12345 and the like are not.
        if (![3, 4, 6, 8].includes(m[0].length - 1)) continue;
        hits++;
        fail("V2", `${rel(file)}:${i + 1}  raw hex ${m[0]} — every colour comes from a token`);
      }
    });
  }
  console.log(`  V2  raw hex           ${hits === 0 ? "none outside tokens.css" : `${hits} found`}`);
}

/* ---------- V2b — no raw dimension outside tokens.css ----------
 *
 * CLAUDE.md: "A raw hex or magic pixel value anywhere else is a bug." The check
 * above enforced the hex half. This is the pixel half, and it is the one that
 * multiplies once components start landing.
 *
 * Allowed literals and nothing else: the identity values 0 and 0px, the border
 * widths 1px and 2px that CLAUDE.md names in prose, 100%, -1px because it is the
 * visually-hidden idiom and changing it breaks the pattern, and 1fr because a
 * grid track is structurally closer to auto than to a measurement. The 3/4
 * product ratio is unitless so it never matches.
 *
 * Media preludes are exempt. var() does not work in a media query, so a
 * breakpoint cannot be a token — that is a language limit, not a discipline
 * failure. The three breakpoints are declared in a comment at the top of
 * tokens.css so there is one place to read them.
 *
 * A media-condition list is exempt wherever it is written, for that identical
 * reason and only for it. Step 12 added the second place the language has one:
 * the `sizes` attribute on <source> and <img> in Gallery.astro, which is a
 * prelude's grammar in an HTML attribute and takes a var() exactly as well as a
 * prelude does — not at all. Without it srcset does nothing, because a browser
 * with no width to work from assumes 100vw and fetches the 1200px file on every
 * phone, which is the opposite of what the widths exist for.
 *
 * The carve-out is the condition, not the tag and not the file: a quoted string
 * containing (min-width: or (max-width: is a media query list, and the lengths
 * paired with those conditions are part of it. Everything else on the line is
 * still matched, so a raw dimension sitting beside one is still caught. The
 * breakpoints inside are the same three declared at the top of tokens.css, and
 * they are read and changed there, exactly as the preludes are.
 *
 * dev-guards.css is excluded entirely. It is inlined behind import.meta.env.DEV
 * and never reaches production, so holding it to production discipline is cost
 * with no return. This is deliberate, not an oversight — do not re-add it.
 *
 * Comments are stripped first, including // line comments — a comment recording
 * that --s-56 is 56px is not a magic value.
 *
 * SVG PATH DATA IS EXEMPT, AND ONLY THE d ATTRIBUTE OF A <path>. Added with
 * SocialLink.astro, which inlines three platform glyphs. A path's d is geometry in
 * the SVG's own unitless coordinate space, and its commands are single letters:
 * "c0-6.627-5.373-12-12-12s-12" is a curve, a number and an "s" for a smooth
 * curve, which UNIT reads as twelve seconds. That is a language collision, the same
 * kind as the media preludes above, not a discipline failure. There is no
 * way to write that data with a token, and a glyph is copied from its source
 * unmodified, so rewording it to dodge the match would mean editing the artwork.
 *
 * WHAT THE EXEMPTION COSTS. A path's d can no longer be checked for a raw
 * dimension, and nothing is lost by that: no CSS length is ever written there. It
 * is the d value alone, matched on <path>, so a style, a width or a class
 * beside it on the same element or the same line is still checked, and so is every
 * other attribute and every stylesheet. The self-test below fails if the carve-out
 * ever starts hiding one of those. The icon's SIZE is not exempt: it is the
 * --icon-size token in tokens.css, which is the only place a size may be written.
 */

{
  const ALLOWED = new Set([
    "0", "0px", "100%", "1fr",
    // Border widths CLAUDE.md names in prose.
    "1px", "2px",
    // Positioning idioms, not design decisions. -1px and inset(50%) are the
    // visually-hidden pattern; 50% with -50% is the centring pair; -100% is an
    // element's own height, which is a definition rather than a magic number.
    "-1px", "50%", "-50%", "-100%",
  ]);

  // Font metric overrides are measured from the font binaries, not chosen.
  // Tokenising them would imply they are design values open to adjustment.
  // Their derivation and provenance live in FONT-SETUP.md.
  const FONT_METRIC = /^\s*(size-adjust|ascent-override|descent-override|line-gap-override)\s*:/;
  // The trailing guard is a negative lookahead, not \b. \b after "%" requires a
  // word character to follow, so "40%;" never matched and every raw percentage
  // in the tree passed silently from the day this check was written.
  const UNIT =
    /-?\d*\.?\d+(px|rem|em|ex|ch|%|vw|vh|dvh|svh|lvh|vmin|vmax|pt|pc|cm|mm|in|deg|rad|turn|ms|s|fr)(?![\w%])/gi;

  // The d value of a <path>, and nothing else: the tag, the attribute name and its
  // quotes stay, so the rest of the element is still matched. See the comment above.
  const PATH_DATA = /(<path\b[^>]*?\sd=)(["'])(?:(?!\2).)*\2/g;

  let hits = 0;
  for (const file of sourceFiles.filter((f) => !f.endsWith("dev-guards.css"))) {
    stripAllComments(readFileSync(file, "utf8"))
      .split(/\r?\n/)
      .forEach((rawLine, i) => {
        if (FONT_METRIC.test(rawLine)) return;
        // Drop the media prelude and any media-condition list before matching,
        // keeping everything else on the line so a declaration or an attribute
        // beside them is still checked.
        const line = rawLine
          .replace(/@media[^{]*\{?/g, "")
          .replace(/(["'`])(?:(?!\1)[^\\])*\((?:min|max)-width:(?:(?!\1)[^\\])*\1/g, "")
          .replace(PATH_DATA, "$1$2$2");
        for (const m of line.matchAll(UNIT)) {
          if (ALLOWED.has(m[0].toLowerCase())) continue;
          hits++;
          fail("V2", `${rel(file)}:${i + 1}  raw dimension ${m[0]} — every size and space comes from a token`);
        }
      });
  }
  console.log(`  V2  raw dimensions    ${hits === 0 ? "none outside tokens.css" : `${hits} found`}`);

  /* Self-test. A carve-out that has never been seen to leave a real dimension
     caught is a hole with a comment on it. */
  const flagged = (s) =>
    [...s.replace(PATH_DATA, "$1$2$2").matchAll(UNIT)].filter((m) => !ALLOWED.has(m[0].toLowerCase())).length;
  const probes = [
    ['<path d="M0-12s-12 5.3c0-6.6-5.4-12-12-12" />', 0, "path commands are not seconds"],
    ['<path d="M0-12s-12 5.3" style="width: 3px" />', 1, "a width beside the path is still caught"],
    ['<path d="M0 0" /><i style="transition: 3s"></i>', 1, "a time outside the path is still caught"],
    ['<rect d="M0-12s-12 5.3" />', 1, "only a <path> is exempt"],
  ];
  let behaving = 0;
  for (const [html, want, why] of probes) {
    if (flagged(html) === want) behaving++;
    else fail("V2", `self-test: ${why} — expected ${want} hit(s), got ${flagged(html)}`);
  }
  console.log(`  V2  path-data self-test ${behaving}/${probes.length} fixtures behave`);
}

/* ---------- V3 — accent containment ----------
 *
 * CLAUDE.md calls the accent rule the single most important constraint in the
 * file: --foil-green and --dispatch mean "you can check this" and nothing else.
 *
 * THIS CHECK ASSERTS SITES, NOT A COUNT. It used to assert "exactly 1", which
 * was the right rule while the docket's fact row was the only sanctioned use.
 * Step 8 added the second one CLAUDE.md names in prose — the input's 2px focus
 * underline, "the one place the accent touches an interactive element, and it
 * is a state, not a fill" — and a bare count of 2 would then have accepted any
 * two references anywhere. Two wrong ones pass a count. They do not pass this.
 *
 * Each sanctioned use is pinned to its file and its selector. A new use fails
 * whatever the total, and moving a sanctioned one fails until this table is
 * updated deliberately, which is the point: the table is the list of places the
 * accent is allowed to be, and editing it is the decision being made out loud.
 */

{
  /* file -> the selector the reference must sit under, and why it is allowed. */
  const SANCTIONED = [
    {
      file: "src/styles/global.css",
      selector: ".docket__value--fact",
      why: "the docket's checkable fact — lead time, dispatch, stock, run counts",
    },
    {
      file: "src/components/Field.astro",
      selector: ".field__input:focus",
      why: "the input focus underline — a state, not a fill. CLAUDE.md names it",
    },
  ];

  const found = [];
  for (const file of sourceFiles) {
    const lines = stripComments(readFileSync(file, "utf8")).split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/--accent|--foil-green|--dispatch\b/.test(line)) {
        found.push({ file: rel(file), line: i + 1, text: line.trim(), lines });
      }
    });
  }

  /* The declaration has to sit inside the rule the table names. Walking back up
     to the nearest selector is what makes this a check on the site rather than
     on the filename — a second --accent added lower down the same file is a
     different rule and fails, which a per-file count would have waved through. */
  const ruleFor = (hit) => {
    for (let k = hit.line - 1; k >= 0; k--) {
      const text = hit.lines[k];
      const m = text.match(/^\s*([^\s@{][^{]*?)\s*\{\s*$/);
      if (m) return m[1].trim();
    }
    return "(no enclosing rule)";
  };

  const unmatched = [...found];
  for (const allowed of SANCTIONED) {
    const idx = unmatched.findIndex(
      (hit) => hit.file === allowed.file && ruleFor(hit) === allowed.selector
    );
    if (idx === -1) {
      fail("V3", `sanctioned accent use is missing: ${allowed.file} ${allowed.selector}`);
      fail("V3", `  ${allowed.why}`);
      fail("V3", "  If it moved, move the row. If it went, delete the row. Never leave both.");
      continue;
    }
    unmatched.splice(idx, 1);
  }

  for (const hit of unmatched) {
    fail("V3", `unsanctioned accent use  ${hit.file}:${hit.line}  ${hit.text}`);
    fail("V3", `  under ${ruleFor(hit)}`);
    fail("V3", "  The accent marks facts a buyer can verify. One misuse costs the");
    fail("V3", "  signal site-wide. If this is genuinely a checkable fact or a");
    fail("V3", "  state CLAUDE.md sanctions, add it to SANCTIONED above by hand.");
  }

  console.log(
    `  V3  accent uses       ${found.length} (${SANCTIONED.length} sanctioned sites)` +
      `${found.length === SANCTIONED.length && !unmatched.length ? " — all at their named selectors" : ""}`
  );
}

/* ---------- V6 — banned constructs ----------
 *
 * ---------- THE ONE CARVE-OUT: CAMPAIGN KEYFRAMES ----------
 *
 * @keyframes was banned outright. CLAUDE.md's "Campaign motion" section now
 * permits one named exception: CSS-only balloons on /black-november, while
 * campaign.json says the campaign is live. A blanket ban made that permission
 * impossible to use, and a gate looser or tighter than the rule it enforces is
 * the failure this repo keeps naming. This is the gate cut to the exception and
 * not an inch wider.
 *
 * A keyframe is permitted only when ALL four hold, and each is checked
 * separately so the failure says which:
 *   1. its name starts with `campaign-`;
 *   2. in src/, it sits in src/styles/campaign.css and nowhere else;
 *   3. in dist/, it reaches dist/black-november/index.html and no other page;
 *   4. in dist/, the campaign is live: startsOn <= today <= endsOn, today read
 *      in Nairobi exactly as src/lib/campaign.ts reads it. The source file is
 *      exempt from this one, because CLAUDE.md gives a follow-up PR seven days
 *      after endsOn to delete the CSS. The built output is not: the build must
 *      stop emitting the motion the day the campaign ends.
 *
 * Condition 3, as the build really behaves: astro.config.mjs sets
 * inlineStylesheets "always", so the build emits no .css file and no
 * stylesheet link. A campaign.css imported only by black-november.astro is
 * inlined into dist/black-november/index.html and nowhere else; imported by
 * Base.astro it is inlined into every page, and condition 3 fails on every
 * page that is not the campaign's. The .css branch below is for the day that
 * config changes to "auto" or "never": a stylesheet file may carry a campaign
 * keyframe only if exactly one built page links it and that page is the
 * campaign's. Without it, that config change would make the rule dead.
 *
 * What it buys: the balloons can ship with the gate on rather than switched
 * off, and the gate still fails on any other animation, anywhere.
 * What it costs: the name `campaign-` is now a key that opens the ban, so
 * everything above is the lock. Nothing else changes: any other @keyframes in
 * any file still fails, and gradients, shadows, scroll-behavior, weight and
 * emoji below are untouched.
 *
 * The keyframe name must sit on the same line as @keyframes, because V6 reads
 * one line at a time. A declaration split across lines fails closed under the
 * blanket ban, never open: the name reads as empty, so it is refused, and the
 * fix is to write the name beside the at-rule.
 */

{
  const CAMPAIGN_CSS = "src/styles/campaign.css";
  const CAMPAIGN_PAGE = "dist/holiday-offer/index.html";
  const CAMPAIGN_NAME = /^campaign-[A-Za-z0-9_-]+$/;
  const KEYFRAMES = /@keyframes\s*([^\s{]*)/gi;
  const BARE = "@keyframes — no scroll animation, no skeleton shimmer";

  const dates = JSON.parse(readFileSync(join(SRC, "data", "campaign.json"), "utf8"));
  const today = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const live = typeof dates.startsOn === "string" && typeof dates.endsOn === "string" && dates.startsOn <= today && today <= dates.endsOn;

  // Built pages, read once, only to answer which of them a stylesheet reaches.
  const builtPages = new Map(
    walkAll(DIST).filter((f) => f.endsWith(".html")).map((f) => [rel(f), readFileSync(f, "utf8")])
  );
  const linkedFrom = (cssFile) => {
    const url = "/" + relative(DIST, cssFile).replace(/\\/g, "/");
    return [...builtPages].filter(([, text]) => text.includes(url)).map(([page]) => page);
  };

  // null when this keyframe is permitted, otherwise the reason it is not.
  const keyframeProblem = (file, name) => {
    if (!CAMPAIGN_NAME.test(name)) return BARE;
    if (!file.startsWith(DIST)) {
      return rel(file) === CAMPAIGN_CSS
        ? null
        : `@keyframes ${name} — a campaign keyframe lives in ${CAMPAIGN_CSS} and nowhere else`;
    }
    if (!live) {
      return `@keyframes ${name} — built outside the campaign (${dates.startsOn} to ${dates.endsOn}, today ${today}); the build must not emit it`;
    }
    const reaches = file.endsWith(".html") ? [rel(file)] : file.endsWith(".css") ? linkedFrom(file) : [];
    return reaches.length === 1 && reaches[0] === CAMPAIGN_PAGE
      ? null
      : `@keyframes ${name} — in dist/ it may reach ${CAMPAIGN_PAGE} and no other page (reaches: ${reaches.join(", ") || "none"})`;
  };

  // A rule is a regex with a label, or a function of (line, file) returning the
  // reason or null. Keyframes need the file, so they are the function.
  const BANNED = [
    [/box-shadow|drop-shadow/i, "shadow — depth is the one luminance step, never a shadow"],
    [/linear-gradient|radial-gradient|conic-gradient/i, "gradient"],
    [/backdrop-filter/i, "backdrop-filter — no glassmorphism"],
    [(line, file) => {
      for (const m of line.matchAll(KEYFRAMES)) {
        const why = keyframeProblem(file, m[1]);
        if (why) return why;
      }
      return null;
    }],
    [/scroll-behavior\s*:\s*smooth/i, "smooth scrolling"],
    [/font-weight\s*:\s*(bold(er)?|[7-9]0{2})\b/i, "font-weight above 600"],
    [/\p{Extended_Pictographic}/u, "emoji — banned anywhere, including code comments", true],
  ];

  const targets = [...sourceFiles];
  if (existsSync(DIST)) targets.push(...walk(DIST));
  else notes.push("dist/ absent — V4 and the built half of V6 skipped. Run npm run build.");

  // Banned *constructs* are only a problem in live code — a comment recording
  // why we do not use one is not a violation. Banned *characters* are a problem
  // everywhere: CLAUDE.md bans emoji "anywhere including code comments". So the
  // property rules run against stripped source and the emoji rule against raw.
  let hits = 0;
  for (const file of targets) {
    const raw = readFileSync(file, "utf8");
    const stripped = stripComments(raw);

    // dist/ is scanned raw, comments and all. In source, a comment recording
    // why we do not use a shadow is not a shadow. In built output there is no
    // such thing as an explanatory comment — a box-shadow that reaches the
    // browser is a violation wherever in the file it sits, and blanking
    // comments there hid exactly what this check exists to find.
    const isBuilt = file.startsWith(DIST);

    for (const [rule, label, scanComments] of BANNED) {
      const lines = (scanComments || isBuilt ? raw : stripped).split(/\r?\n/);
      lines.forEach((line, i) => {
        const why = typeof rule === "function" ? rule(line, file) : rule.test(line) ? label : null;
        if (why) {
          hits++;
          fail("V6", `${rel(file)}:${i + 1}  ${why}`);
        }
      });
    }
  }
  console.log(`  V6  banned            ${hits === 0 ? `none in ${targets.length} files` : `${hits} found`}`);
}

/* ---------- V7 — data-system implies a background ----------
 *
 * An element that sets data-system remaps --bg, --fg, --surface, --border and
 * --accent for its whole subtree. If it then never paints --bg, it inherits the
 * surrounding ground while its text and borders switch systems — light-system
 * ink on the dark canvas, or the reverse. It reads as broken and every colour
 * involved is a legitimate token, so nothing else catches it.
 *
 * contrast.mjs cannot: the failing pairing only exists at runtime, as a
 * consequence of where the element sits. That is why this is a structural check
 * and not another row in the pairings table — fixing the one component that had
 * the bug would not have stopped the next one.
 */

{
  // <body> is the one legitimate exception: its background is declared once in
  // global.css rather than in the layout. The assertion below keeps that
  // exemption honest instead of taking it on trust.
  const EXEMPT = new Set(["Base.astro"]);
  const PAINTS_BG = /background-color:\s*var\(--bg\)/;

  if (!PAINTS_BG.test(readFileSync(join(SRC, "styles", "global.css"), "utf8"))) {
    fail("V7", "global.css no longer paints background-color: var(--bg) — the Base.astro exemption is void");
  }

  let carriers = 0;
  for (const file of sourceFiles.filter((f) => f.endsWith(".astro"))) {
    const src = stripComments(readFileSync(file, "utf8"));
    if (!/data-system\s*=/.test(src)) continue;
    carriers++;
    if (EXEMPT.has(basename(file))) continue;
    if (!PAINTS_BG.test(src)) {
      fail("V7", `${rel(file)}  sets data-system but never declares background-color: var(--bg)`);
    }
  }
  console.log(`  V7  system carriers   ${carriers} checked, all paint --bg`);
}

/* ---------- V8 — the closed stamp belongs to the docket ----------
 *
 * CLAUDE.md: the Seal fill renders in the docket's Stock row and nowhere else.
 * Everywhere else — cards, product page actions, listings — sold-out status is
 * --fg-muted mono with no fill.
 *
 * This is the same class of rule as V3 and it erodes the same way. Nothing fails
 * when a second component reaches for .stamp: the build passes, the colour is a
 * legitimate token, the page looks deliberate, and the only casualty is that
 * Seal stops meaning closed. It cost a category page three fills and a product
 * page four before anyone counted them.
 *
 * Containment in source. V8b below counts the fills per built page, which is the
 * rule itself; this one keeps the class from spreading to a second component in
 * the first place, where the fix is cheap and obvious rather than a page count
 * someone has to trace back to a component.
 */

{
  // Docket.astro is the only component that may apply the class. global.css is
  // the stylesheet that defines it. Everything else in src/ is a stray —
  // including .css and .ts, which an .astro-only scan walked straight past.
  const HOME = "Docket.astro";
  const DEFINES = "global.css";
  const uses = [];

  for (const file of sourceFiles) {
    stripAllComments(readFileSync(file, "utf8"))
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (/\bstamp\b/.test(line)) uses.push({ file, line: i + 1 });
      });
  }

  const strays = uses.filter((u) => ![HOME, DEFINES].includes(basename(u.file)));

  if (!uses.some((u) => basename(u.file) === HOME)) {
    fail("V8", `${HOME} no longer stamps its Stock row — the closed stamp has no home`);
  }
  if (!uses.some((u) => basename(u.file) === DEFINES)) {
    fail("V8", `${DEFINES} no longer defines .stamp — the class the docket applies does not exist`);
  }
  for (const s of strays) {
    fail("V8", `${rel(s.file)}:${s.line}  .stamp outside ${HOME}`);
  }
  if (strays.length) {
    fail("V8", "  Sold-out status outside the docket is --fg-muted mono, uppercase, no");
    fail("V8", "  fill. Nine fills on a grid read as the page's colour scheme rather");
    fail("V8", "  than as an exception, which costs Seal the one thing it means.");
  }

  console.log(
    `  V8  closed stamp      ${uses.length} reference(s) across ${sourceFiles.length} source files` +
      `${strays.length === 0 ? `, ${HOME} and ${DEFINES} only` : `, ${strays.length} stray`}`
  );
}

/* ---------- V8b — one Seal fill per rendered page ----------
 *
 * The check V8 defers to, and the one that actually states the rule: at most one
 * Seal fill on any page a buyer can load. V8 constrains which component may spend
 * the colour; only this one constrains how often it gets spent, because one
 * component rendered three times spends it three times and source containment
 * cannot see that.
 *
 * It is countable from dist/ and nowhere else. A category page renders one
 * component once per product, a product page renders two dockets and a grid of cards, and no
 * amount of reading src/ tells you the totals. That is why this is measured, not
 * reasoned about — the same reason V4 weighs the built pages instead of
 * estimating them.
 *
 * Shippable only since Docket's fill became opt-in and defaulted off. Before
 * that the homepage rendered two reveals, so two dockets, so two fills, and
 * this gate would have shipped already failing.
 */

if (existsSync(DIST)) {
  // The class attribute, not the bare word: a class list carrying stamp counts,
  // and a page that merely says "stamp" in prose does not.
  const FILL = /class="[^"]*\bstamp\b[^"]*"/g;

  let total = 0;
  let worst = 0;
  const over = [];

  for (const page of walkAll(DIST).filter((f) => f.endsWith(".html"))) {
    const fills = [...readFileSync(page, "utf8").matchAll(FILL)].length;
    total += fills;
    worst = Math.max(worst, fills);
    if (fills > 1) over.push(`${rel(page)}  ${fills} Seal fills on one page`);
  }

  for (const o of over) fail("V8b", o);
  if (over.length) {
    fail("V8b", "  Seal means closed exactly as long as it is rare. Pass detail only");
    fail("V8b", "  where a single product is under examination; every other surface");
    fail("V8b", "  reads the Stock row as --fg-muted mono with no fill.");
  }

  console.log(`  V8b Seal fills        ${total} across the site, ${worst} the most on any page (max 1)`);
} else {
  notes.push("dist/ absent — V8b not counted. Run npm run build.");
}

/* ---------- V9 — the pairings table is complete ----------
 *
 * Numbered V9 because V8 is the closed-stamp check above.
 *
 * Every token that resolves as --fg, --fg-muted or --accent must have a row in
 * contrast.mjs against every token that can resolve as --bg or --surface in the
 * same scope. Not the pairings someone remembered to add — the pairings the
 * scoping in tokens.css makes reachable.
 *
 * Four tokens have now failed on a surface nobody thought to check: --sisal on
 * Kraft Board, --kraft-deep on kraft, and --muted and --dispatch on kraft. That
 * is not four oversights, it is one gap in the table, and it is the wrong shape
 * of thing to fix four times. contrast.mjs proves the listed pairings pass; this
 * proves the list is the right list.
 *
 * The mechanism the misses share: --fg-muted and --accent are scoped aliases, so
 * one class puts them on two grounds per system without naming either. Nothing
 * in the component says "sisal on kraft board" — the docket says --fg-muted on
 * --surface, and which surface that is depends on where it renders. So the
 * reachable set has to be derived from the scope blocks, never enumerated by
 * hand, because enumerating by hand is the failure.
 *
 * Borders are excluded on purpose. --border is not text, and WCAG's non-text
 * 3:1 does not apply to the hairlines here — a docket edge is not a control
 * boundary, and a disabled control is explicitly exempt.
 */

{
  const TEXT_ROLES = ["fg", "fg-muted", "accent"];
  const SURFACE_ROLES = ["bg", "surface"];

  const tokensSrc = stripComments(readFileSync(TOKENS, "utf8"));
  const contrastPath = join(ROOT, "scripts", "contrast.mjs");
  const contrastSrc = stripComments(readFileSync(contrastPath, "utf8"));

  // Every block opened by `selector {`, sliced to its matching close brace so a
  // :root nested inside an @media is read as the :root scope it is.
  const blocksFor = (pattern) => {
    const out = [];
    const re = new RegExp(`${pattern}\\s*\\{`, "g");
    let m;
    while ((m = re.exec(tokensSrc))) {
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < tokensSrc.length && depth > 0) {
        if (tokensSrc[i] === "{") depth++;
        else if (tokensSrc[i] === "}") depth--;
        i++;
      }
      out.push(tokensSrc.slice(start, i - 1));
    }
    return out;
  };

  // Only `--role: var(--token)` counts. The palette block assigns raw hex, which
  // is a definition rather than a mapping, and must not be read as one.
  const mapping = (label, pattern) => {
    const roles = {};
    const blocks = blocksFor(pattern);
    for (const block of blocks) {
      for (const [, role, token] of block.matchAll(/--([a-z-]+)\s*:\s*var\(\s*--([a-z0-9-]+)\s*\)/g)) {
        roles[role] = token;
      }
    }
    return { label, roles, present: blocks.length > 0 };
  };

  const scopes = [
    // Bare :root is the fail-safe light system, not a theoretical scope. An
    // element that never receives data-system renders from it, so its pairings
    // are as reachable as either explicit system's.
    mapping(":root", ":root"),
    mapping('[data-system="dark"]', '\\[data-system="dark"\\]'),
    mapping('[data-system="light"]', '\\[data-system="light"\\]'),
  ];

  // The table, read out of contrast.mjs rather than restated here. Only the two
  // token names of each row matter; the ratio is contrast.mjs's job.
  const pairingsBlock = contrastSrc.match(/const PAIRINGS\s*=\s*\[([\s\S]*?)\n\];/);
  const have = new Set();
  let rowsSeen = 0;

  if (!pairingsBlock) {
    fail("V9", `could not find the PAIRINGS table in ${rel(contrastPath)} — this check is blind`);
  } else {
    rowsSeen = [...pairingsBlock[1].matchAll(/\[\s*"/g)].length;
    const parsed = [...pairingsBlock[1].matchAll(/\[\s*"([a-z0-9-]+)"\s*,\s*"([a-z0-9-]+)"/g)];
    for (const [, fg, bg] of parsed) have.add(`${fg} on ${bg}`);
    // A regex that silently stops matching turns this into a check that passes
    // because it found nothing. Count the rows two ways and compare.
    if (parsed.length !== rowsSeen) {
      fail("V9", `parsed ${parsed.length} of ${rowsSeen} PAIRINGS rows — the parser lost rows, fix it before trusting this`);
    }
  }

  // Distinct pairings. :root and [data-system="light"] map the same six tokens,
  // deliberately — light is the fail-safe — so counting both would overstate.
  const required = new Set();
  const missing = new Map();

  for (const { label, roles, present } of scopes) {
    const texts = TEXT_ROLES.filter((r) => roles[r]);
    const surfaces = SURFACE_ROLES.filter((r) => roles[r]);

    // A scope that exists but yields nothing is this check going quietly blind
    // on that scope — the selector was renamed, or the roles were, and the
    // derivation silently narrowed instead of failing. Cheap to assert, and the
    // failure it prevents is the whole point of deriving rather than listing.
    if (present && (!texts.length || !surfaces.length)) {
      fail("V9", `${label} is declared in tokens.css but yields no pairing`);
      fail("V9", `  text roles found: ${texts.join(", ") || "none"} — ground roles: ${surfaces.join(", ") || "none"}`);
      fail("V9", `  A scope this check cannot read is a scope it is not checking.`);
      continue;
    }
    if (!present) continue;

    for (const textRole of texts) {
      for (const surfaceRole of surfaces) {
        const key = `${roles[textRole]} on ${roles[surfaceRole]}`;
        required.add(key);
        if (!have.has(key) && !missing.has(key)) {
          missing.set(key, `--${textRole} on --${surfaceRole} in ${label}`);
        }
      }
    }
  }

  if (!required.size) {
    fail("V9", "derived no pairings from tokens.css — the scope blocks moved and this check is blind");
  }

  for (const [key, where] of missing) {
    fail("V9", `${key} is reachable and has no PAIRINGS row — ${where}`);
  }
  if (missing.size) {
    fail("V9", "  Add the row to scripts/contrast.mjs and let it compute the ratio.");
    fail("V9", "  If it fails, correct the token against every surface it sits on.");
  }

  console.log(
    `  V9  pairings table    ${required.size} reachable, ${rowsSeen} listed, ${missing.size} unchecked`
  );
}

/* ---------- V10 — tag-specific attributes follow the tag ----------
 *
 * A component that picks its own element must derive every attribute belonging
 * to that element from the same condition. Button.astro picked the tag on
 * `href && !disabled` and then emitted `href` unconditionally with `type` keyed
 * off `href`, so <Button href disabled> rendered <button href> with no type —
 * and a button with no type defaults to submit.
 *
 * Nothing was broken, because no caller passed both. That is exactly why this is
 * a source check and not only a built-output one: the defect was in the
 * contract, not in any rendered page, and a dist scan would have sat green over
 * it until step 7 put a button inside a form. V10b below scans dist anyway,
 * because source containment cannot see what a future component renders. Neither
 * half is sufficient alone — the same shape as V8 and V8b.
 *
 * The condition must be a bare identifier. `const Tag = a && !b ? "a" : "button"`
 * is unparseable against an attribute expression without an AST, so the rule is
 * that you name it. Naming it is also what makes the guard legible at each
 * attribute, which is the actual fix.
 */

{
  // Attributes that mean something on one of these elements and not the other.
  const TAG_SPECIFIC = ["href", "target", "rel", "download", "type"];

  const openingTag = (src, name) => {
    const start = src.indexOf(`<${name}`);
    if (start < 0) return null;
    let depth = 0;
    for (let i = start; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      else if (src[i] === ">" && depth === 0) return src.slice(start, i + 1);
    }
    return null;
  };

  // name -> raw expression, brace-balanced so a ternary inside an attribute is
  // read whole rather than truncated at its first closing brace.
  const attrsOf = (open) => {
    const out = {};
    const re = /([a-zA-Z:-]+)=\{/g;
    let m;
    while ((m = re.exec(open))) {
      let depth = 1;
      let i = re.lastIndex;
      while (i < open.length && depth > 0) {
        if (open[i] === "{") depth++;
        else if (open[i] === "}") depth--;
        i++;
      }
      out[m[1]] = open.slice(re.lastIndex, i - 1);
      re.lastIndex = i;
    }
    return out;
  };

  let components = 0;
  let guarded = 0;

  for (const file of sourceFiles.filter((f) => f.endsWith(".astro"))) {
    const src = stripAllComments(readFileSync(file, "utf8"));
    const decl = /const\s+([A-Z][\w$]*)\s*=\s*([^;]*?)\s*\?\s*"([a-z]+)"\s*:\s*"([a-z]+)"\s*;/g;
    let m;

    while ((m = decl.exec(src))) {
      const [, name, rawCond, tagA, tagB] = m;
      components++;
      const guard = rawCond.trim();

      if (!/^[A-Za-z_$][\w$]*$/.test(guard)) {
        fail("V10", `${rel(file)}  ${name} picks <${tagA}> or <${tagB}> on an inline condition: ${guard}`);
        fail("V10", `  Extract it to a named const and guard each tag-specific attribute with it.`);
        fail("V10", `  An inline condition cannot be matched against an attribute expression here.`);
        continue;
      }

      const open = openingTag(src, name);
      if (!open) {
        fail("V10", `${rel(file)}  ${name} is declared as a conditional tag but never rendered`);
        continue;
      }

      const attrs = attrsOf(open);
      const word = new RegExp(`\\b${guard}\\b`);

      for (const attr of TAG_SPECIFIC) {
        if (!(attr in attrs)) continue;
        if (!word.test(attrs[attr])) {
          fail("V10", `${rel(file)}  <${name}> emits ${attr}={${attrs[attr]}} without consulting ${guard}`);
          fail("V10", `  ${attr} belongs to one of <${tagA}>/<${tagB}>. Derive it from ${guard}, not from a prop.`);
        }
      }

      // A <button> with no type attribute defaults to submit. If either branch
      // renders one, the attribute has to be there.
      if ((tagA === "button" || tagB === "button") && !("type" in attrs)) {
        fail("V10", `${rel(file)}  <${name}> can render a <button> and never emits type — an omitted type defaults to submit`);
      }

      guarded++;
    }
  }

  // Counted from clean passes, not from the loop reaching the end — a summary
  // line that reads "all guarded" while failures are queued below it is the
  // report lying about its own result.
  const clean = components === guarded && !failures.some((f) => f.startsWith("V10 "));
  console.log(
    `  V10 tag attributes    ${components} conditional-tag component(s)${clean ? ", all guarded" : `, ${components - guarded || "some"} unguarded`}`
  );
}

/* ---------- V10b — the rendered elements agree ----------
 *
 * What actually reached the browser. V10 constrains the components in src/;
 * this constrains every element in dist/, including ones written straight into
 * a page without going through a component.
 */

if (existsSync(DIST)) {
  const ANCHOR_ONLY = ["href", "target", "rel", "download"];
  let buttons = 0;
  let anchors = 0;

  for (const page of walkAll(DIST).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(page, "utf8");

    for (const [tag] of html.matchAll(/<button\b[^>]*>/g)) {
      buttons++;
      for (const attr of ANCHOR_ONLY) {
        if (new RegExp(`\\s${attr}[=\\s>]`).test(tag)) {
          fail("V10b", `${rel(page)}  <button> carries ${attr} — that attribute belongs to an anchor`);
        }
      }
      if (!/\stype[=\s>]/.test(tag)) {
        fail("V10b", `${rel(page)}  <button> with no type — an omitted type defaults to submit`);
      }
    }

    for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
      anchors++;
      if (/\stype[=\s>]/.test(tag)) {
        fail("V10b", `${rel(page)}  <a> carries type — that attribute belongs to a button`);
      }
    }
  }

  const bad = failures.filter((f) => f.startsWith("V10b ")).length;
  console.log(
    `  V10b rendered tags    ${buttons} button(s), ${anchors} anchor(s), ${bad === 0 ? "attributes agree" : `${bad} mismatched`}`
  );
} else {
  notes.push("dist/ absent — V10b not counted. Run npm run build.");
}

/* ---------- V11 — CLAUDE.md's palette matches tokens.css ----------
 *
 * CLAUDE.md prints the palette as a table of token names and hex values, and it
 * is the file every session is told to read first. When a token is corrected in
 * tokens.css and the table is not, the authoritative document states a colour
 * the source contradicts — and it stated two: --muted and --dispatch sat at
 * their pre-correction values while the real ones had already shipped.
 *
 * That is the exact failure CLAUDE.md documents twice in its own contrast
 * section, reproduced in the document doing the documenting. The only reason it
 * survived is that every gate here reads code and none read markdown.
 *
 * One direction only. Everything the table claims must be true; tokens.css is
 * free to hold tokens the table does not print, because it holds type, space and
 * structure tokens that are not palette entries.
 *
 * WHERE THIS COVERAGE ENDS, and it ends early.
 *
 * This reads hex values in the palette tables. Nothing else. Every prose claim
 * CLAUDE.md makes about a token is unchecked: which token a component uses, what
 * a rule is for, which surface something sits on, what the disabled state is
 * outlined in. Those are the sentences that go stale, and both drifts found so
 * far were found by review rather than by a gate — the palette hexes, and then
 * the Buttons spec still saying the disabled outline was --border after the code
 * had moved to --fg-muted.
 *
 * Do not extend this into a prose checker. Deciding whether a sentence about a
 * token still describes the code needs judgement about what the sentence means,
 * and a gate that guesses at meaning produces confident wrong answers and then
 * gets muted — which costs more than the checking is worth. The hex table is
 * mechanical and therefore checkable; the prose around it is not, and stays a
 * job for whoever reads the diff.
 */

{
  const paletteOf = (source) => {
    const out = {};
    for (const [, name, hex] of stripComments(source).matchAll(
      /--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g
    )) {
      out[name] = hex.toLowerCase();
    }
    return out;
  };

  const tokens = paletteOf(readFileSync(TOKENS, "utf8"));
  const doc = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");

  // Table rows read `--token-name   #hex   description`, one per line.
  const claims = [...doc.matchAll(/^--([a-z0-9-]+)\s+(#[0-9a-fA-F]{3,8})\b/gm)];

  if (claims.length === 0) {
    fail("V11", "no palette rows found in CLAUDE.md — the table moved and this check is blind");
  }

  let mismatched = 0;
  for (const [, name, claimed] of claims) {
    const actual = tokens[name];
    if (!actual) {
      mismatched++;
      fail("V11", `CLAUDE.md documents --${name}, which tokens.css does not define`);
      continue;
    }
    if (actual !== claimed.toLowerCase()) {
      mismatched++;
      fail("V11", `CLAUDE.md says --${name} is ${claimed}, tokens.css says ${actual}`);
    }
  }
  if (mismatched) {
    fail("V11", "  Correct the table. It is the file every session reads first, and a");
    fail("V11", "  palette it prints wrongly is worse than one it does not print at all.");
  }

  console.log(
    `  V11 documented hexes  ${claims.length} row(s) in CLAUDE.md, ${mismatched === 0 ? "all match tokens.css" : `${mismatched} wrong`}`
  );
}

/* ---------- V4 — build output shape, the one script, and page weight ----------
 *
 * This check used to assert zero JavaScript: no <script> tag in any page, no .js
 * in dist/. Step 7 shipped the cart, which CLAUDE.md has always named as the one
 * permitted exception, so the old assertion could not survive as written.
 *
 * It was not simply loosened. "Zero scripts" is trivially checkable and needs no
 * judgement; "one script" is a budget, and a budget nobody counts becomes a
 * comment. So the assertion moved from absence to containment, and it is
 * strictly more work to violate by accident than the old one was:
 *
 *   - exactly one .js file in the whole of dist/
 *   - it is named, so a second entry chunk cannot quietly take its place in the
 *     count. astro.config.mjs names it; two would collide and fail the build
 *   - under the byte budget below, so the cart cannot grow into an application
 *   - every page references that same one URL, and no page references a second
 *     script. One file, cached once, across the several product pages a buyer
 *     opens in a session
 *   - no inline <script> body anywhere in the output. Astro inlines a small
 *     hoisted script by default, which put a copy of the cart into all ten
 *     pages and left dist/ with no .js file for a gate to find. An inline body
 *     is how "one script" silently becomes ten
 *
 * The old rule survives where it still applies: a page may not carry executable
 * markup of its own, only a reference to the one bundle.
 *
 * THE BUDGET HAS MOVED TWICE. 5KB to 6.5KB at step 8; 6.5KB to 7KB at step 10.
 * Both are recorded here, because a budget that quietly follows whatever the
 * file currently weighs is not a budget, and the way that starts is a raise
 * nobody wrote down.
 *
 * STEP 8, 5KB -> 6.5KB, bought the checkout submit and the confirmation screen.
 * Most of the growth was error copy CLAUDE.md requires: every message says what
 * happened and what to do, and those sentences are the point rather than
 * padding. The two line painters were one loop written twice and were merged
 * before the number moved.
 *
 * STEP 10, 6.5KB -> 7KB, bought order lookup — the sixth job this one script
 * does, and the client half of a fifth endpoint. It cannot go anywhere else:
 * CLAUDE.md permits exactly one script, so "put it in a second file" has never
 * been on the table, and that is the constraint that makes this number rise
 * rather than the file count.
 *
 * SHRINKING CAME FIRST, AND IT WAS THE LARGER HALF. Step 10 removed roughly 930
 * bytes before moving anything: thirty-one document.querySelector calls became
 * one helper, nine "aria-disabled" literals a constant, the two forms' shared
 * fetch-and-busy-button dance one send(), their identical error clearing one
 * clearErrors(), the message-into-a-slot pattern one say(), the two
 * items-to-order conversions one toOrder(), and setFieldError absorbed a focus
 * call each caller was repeating. The tracking form still did not fit by 62
 * bytes.
 *
 * WHAT WAS REJECTED TO GET THOSE 62 BYTES, and why the number moved instead:
 * folding the checkout submit and the tracking submit into one generic form
 * handler. It would have fitted. It would also have buried the payment path
 * inside an abstraction with eight parameters, and CLAUDE.md requires that path
 * to be read line by line before every merge. A budget is not worth making the
 * money code harder to read.
 *
 * 7KB leaves roughly 450 bytes over the measured size — less headroom than the
 * step 8 raise left, deliberately. The next feature that needs a kilobyte fails
 * this check, which is the whole job.
 *
 * STEP 13, 7KB -> 7.5KB, bought /order-received polling /api/mpesa/status until
 * the STK push it just sent has an actual answer, replacing the redirect to
 * IntaSend's hosted page that used to close this loop. That is the client half
 * of the "buyer-facing flow is not wired" gap BUILD-ORDER section 9 named and
 * deferred — it could not be built before now because nothing existed to poll.
 *
 * SHRUNK FIRST, AS REQUIRED. /track's reveal-one-of-N-status-blocks loop was
 * already duplicating exactly the shape the new poller needed, so both now
 * share one showStatus() instead of carrying two copies of "hide them all,
 * show one" — a net addition smaller than writing the poller against a second
 * copy of that loop would have been. The poller itself went through two
 * passes: the first attempt was 373 bytes over budget; folding its two
 * setTimeout-and-retry branches (one per outcome) into one retry() closure
 * and inlining the two timing constants at their single call sites each
 * (naming them cost two identifiers for numbers read exactly once) closed
 * most of that before the budget moved at all.
 *
 * WHAT WAS NOT CUT TO AVOID THIS RAISE: the eight-minute give-up state
 * ("stalled", pointing the buyer at /track and /contact). A page that polls
 * forever with no way out for a buyer who left the tab open is the same
 * "something went wrong" silence CLAUDE.md's copy rules ban everywhere else on
 * this site, and cutting it to save roughly 150 bytes would have paid for the
 * budget with the flow's honesty instead of with a number.
 *
 * 7.5KB IS FINAL. THERE IS NO NEXT RAISE TO ARGUE FOR. Every raise above was
 * argued honestly: each bought a named feature, each shrank more than it spent,
 * and each wrote down what it refused to cut. That is precisely what would make
 * a fourth one feel earned, and it is why the number stops here instead. Three
 * defensible raises are how a budget becomes a record of what the file happened
 * to weigh, one good argument at a time.
 *
 * So the next feature that does not fit is not a raise. It is a cut, or it is
 * paid for by deleting something already in this file, and if neither is
 * acceptable then the feature does not ship — which is the sentence this whole
 * budget existed to be able to say. Nothing above is a template for writing a
 * fourth paragraph. This one is the argument against it, written now, while
 * nobody needs it and it is therefore still easy to mean.
 *
 * STEP 14, 7.5KB -> 9KB, AN OWNER OVERRIDE OF THE SENTENCE ABOVE, NOT A FOURTH
 * ARGUMENT. On 7 December 2026 Ric instructed that a Meta pixel go on the site,
 * having been told that the script sat at 7,668 of 7,680 bytes and that this
 * file called the limit final. The sentence above stays true as written: the
 * pixel did not fit, and nothing was cut to make it. The number moved because
 * the owner decided the feature ships, and that decision is his to make about
 * his own file. It is recorded here, and in CLAUDE.md, so that it reads as a
 * decision and not as a budget following the file.
 *
 * WHAT IT BOUGHT: the pixel loader, ViewContent, AddToCart, InitiateCheckout and
 * a Purchase fired from the confirmation screen once /api/mpesa/status says paid.
 * That is roughly 1,060 bytes. A Meta ad test cannot be measured, and an
 * optimiser cannot learn, from Landing Page Views alone.
 *
 * WHAT IT COST, and none of it is the bytes: the privacy page no longer says
 * "no tracking pixels" and "no cookies", on a site whose buyer arrives suspicious
 * and where every claim is meant to be checkable. The optional checkbox that
 * gated sharing with Meta is gone, replaced by the pixel not loading on the
 * production-host-only, Global-Privacy-Control, test-product and /track
 * conditions in cart.ts, so the opt-in a buyer could see became an opt-out they
 * have to know about.
 *
 * NOTHING WAS SHRUNK FIRST, which the rule above requires, and that is a miss
 * recorded rather than hidden. The 9KB figure leaves about 490 bytes over the
 * measured size. It is the new ceiling for the next owner decision, and this
 * paragraph is still not a template for a fifth.
 */

/* ---------- V4 — the one ld+json block, held to an allowlist ----------
 *
 * Checking only the top-level @type let an Organization carry anything inside
 * it: an aggregateRating nobody gave, a nested Product with an Offer, a review.
 * Each of those is a claim a search engine may render as a rich result, and
 * CLAUDE.md bans ratings before real reviews exist and stock or price figures
 * that are not true. So the block is matched against the exact shape
 * lib/site.ts organizationLd() emits: these keys and no others, at every
 * depth. Only `contactPoint` may hold an object; every other value must be a
 * string, so a nested object anywhere fails, and the message names its keys.
 *
 * Adding a field is a deliberate edit to LD_SHAPE, in the same commit that
 * adds it to organizationLd(), which is the point.
 */
const LD_SHAPE = {
  "@context": "string",
  "@type": "Organization",
  name: "string",
  url: "string",
  contactPoint: {
    "@type": "ContactPoint",
    telephone: "string",
    email: "string",
    contactType: "string",
    areaServed: "string",
  },
};

const kindOf = (v) => (v === null ? "null" : Array.isArray(v) ? "an array" : typeof v === "object" ? "an object" : typeof v);

/** Every way `value` departs from `shape`, each naming the key at fault. */
function ldViolations(value, shape = LD_SHAPE, path = "") {
  const where = path || "the block";
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [`${where} must be an object, found ${kindOf(value)}`];
  }
  const out = [];
  for (const [key, v] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(shape, key)) {
      out.push(`key "${at}" is not permitted`);
      continue;
    }
    const want = shape[key];
    if (typeof want === "object") {
      out.push(...ldViolations(v, want, at));
    } else if (typeof v !== "string") {
      const inner = v && typeof v === "object" ? ` holding keys ${Object.keys(v).map((k) => `"${at}.${k}"`).join(", ")}` : "";
      out.push(`key "${at}" must be a string, found ${kindOf(v)}${inner}`);
    } else if (want !== "string" && v !== want) {
      out.push(`key "${at}" must be "${want}", found "${v}"`);
    }
  }
  if (!Object.hasOwn(value, "@type")) out.push(`key "${path ? `${path}.` : ""}@type" is missing`);
  return out;
}

/* Self-test. A check that has never been seen to fail is a comment, so V4
   feeds itself the two claims this allowlist exists to stop, and the block
   the site actually ships, before trusting any of it against dist/. */
{
  const good = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "MomentAura",
    url: "https://momentaurastores.co.ke",
    contactPoint: {
      "@type": "ContactPoint",
      telephone: "+254753181901",
      email: "customercare@momentaurastores.co.ke",
      contactType: "customer service",
      areaServed: "KE",
    },
  };
  const cases = [
    ["the shipped Organization block", good, null],
    [
      "a nested Product",
      { ...good, contactPoint: { ...good.contactPoint, productSupported: { "@type": "Product", name: "Crew tee" } } },
      "contactPoint.productSupported",
    ],
    ["an aggregateRating", { ...good, aggregateRating: { "@type": "AggregateRating", ratingValue: "5", reviewCount: "12" } }, "aggregateRating"],
  ];
  let ok = 0;
  for (const [label, block, mustName] of cases) {
    const found = ldViolations(block);
    if (mustName === null) {
      if (found.length === 0) ok++;
      else fail("V4", `ld+json self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(`"${mustName}"`))) ok++;
    else fail("V4", `ld+json self-test: ${label} should fail naming "${mustName}", got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V4  ld+json self-test ${ok}/${cases.length} fixtures behave (1 passes, 2 fail by name)`);
}

/* ---------- what each page's photographs cost it ----------
 *
 * Until step 12 this budget counted markup, fonts and the cart, and no image
 * bytes at all — because there were no images. It would have kept passing the
 * day photography landed: five reveals at 70KB each is 350KB of a 500KB
 * homepage budget arriving without a single number on this report moving. A
 * budget blind to the largest thing it is meant to weigh is a comment.
 *
 * ONE FILE PER <img>, NOT ALL SIX. A <picture> offers six renditions and the
 * browser fetches exactly one, so charging the page for all six would be a
 * number no visitor ever pays, and a budget nobody can hit is ignored as fast
 * as one nobody counts. Two elements that would choose identically are one
 * download, and are charged once; the argument is beside the page budgets below.
 *
 * WHICH ONE: the largest WebP candidate. That is the worst realistic case and
 * the target case at the same time, which is the only reason it is worth
 * using. Worst, because AVIF is the smaller of the two formats and WebP is
 * what a browser falls back to. Target, because CLAUDE.md aims this budget at
 * a phone on a metered Kenyan bundle, and a phone at 400px CSS width on a 3x
 * screen asks for 1200px — the largest candidate is what it gets, not the
 * smallest. Counting the 400w file would flatter the number on the exact
 * device it exists to protect.
 */
function imageCost(source, sizeOf) {
  /* Candidates offered by one element: every srcset entry plus the img src. */
  const heaviest = (block) => {
    const urls = [];
    for (const [, set] of block.matchAll(/\ssrcset=["']([^"']+)["']/gi)) {
      for (const part of set.split(",")) {
        const url = part.trim().split(/\s+/)[0];
        if (url) urls.push(url);
      }
    }
    for (const [, src] of block.matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)) urls.push(src);
    /* WebP is the fallback format, so it is the heavier of the two on offer
       and the one a browser without AVIF is served. If an element offers no
       WebP at all, weigh whatever it does offer. */
    const webp = urls.filter((u) => u.endsWith(".webp"));
    return Math.max(0, ...(webp.length ? webp : urls).map(sizeOf));
  };

  /* Everything a browser reads to choose a file: each <source> and <img> with
     its srcset, sizes, src, type and media. Class, alt and loading are left
     out, because they do not change which file is fetched. */
  const selection = (block) =>
    JSON.stringify(
      [...block.matchAll(/<(source|img)\b[^>]*>/gi)].map(([tag, name]) => [
        name.toLowerCase(),
        ...["srcset", "sizes", "src", "type", "media"].map(
          (attr) => new RegExp(`\\s${attr}=["']([^"']*)["']`, "i").exec(tag)?.[1] ?? null
        ),
      ])
    );

  const charged = new Set();
  let total = 0;
  const charge = (block) => {
    const key = selection(block);
    if (charged.has(key)) return;
    charged.add(key);
    total += heaviest(block);
  };
  /* <picture> first, as one element with one fetch, then whatever bare <img>
     is left once those blocks are removed — so an image inside a picture is
     never counted twice. */
  const pictures = [...source.matchAll(/<picture\b[\s\S]*?<\/picture>/gi)];
  for (const [block] of pictures) charge(block);
  const rest = source.replace(/<picture\b[\s\S]*?<\/picture>/gi, "");
  for (const [tag] of rest.matchAll(/<img\b[^>]*>/gi)) charge(tag);
  return total;
}

/* Self-test. The first two cases fail if an identical pair is charged twice,
   as pictures or as bare images. The other two fail if the grouping is ever
   widened past identical selection. */
{
  const bytesOf = { "/a-400.webp": 10, "/a-800.webp": 30, "/b-800.webp": 30 };
  const picture = (sizes, small = "/a-400.webp", large = "/a-800.webp") =>
    `<picture><source type="image/webp" srcset="${small} 400w, ${large} 800w" sizes="${sizes}">` +
    `<img src="${large}" sizes="${sizes}" alt=""></picture>`;
  const cases = [
    ["two identical pictures", picture("50vw") + picture("50vw"), 30],
    ["two identical bare images", '<img src="/a-800.webp" alt="">'.repeat(2), 30],
    ["one file under two sizes values", picture("50vw") + picture("100vw"), 60],
    ["one sizes value over different candidates", picture("50vw") + picture("50vw", "/a-400.webp", "/b-800.webp"), 60],
  ];
  let ok = 0;
  for (const [label, markup, want] of cases) {
    const got = imageCost(markup, (url) => bytesOf[url] ?? 0);
    if (got === want) ok++;
    else fail("V4", `image cost self-test: ${label} should be charged ${want}, got ${got}`);
  }
  console.log(`  V4  image cost self-test ${ok}/${cases.length} fixtures behave (2 counted once, 2 counted twice)`);
}

if (existsSync(DIST)) {
  const files = walkAll(DIST);
  const bytes = (p) => statSync(p).size;

  const html = files.filter((f) => f.endsWith(".html"));
  const js = files.filter((f) => f.endsWith(".js"));
  const fonts = files.filter((f) => f.endsWith(".woff2"));

  // 9KB. Raised from 7.5KB on 7 December 2026 by the owner's instruction, to
  // carry the Meta pixel — see STEP 14 in the note above, which says what it
  // bought, what it cost, and that nothing was shrunk first. A feature that does
  // not fit is still cut, or paid for by deleting something already here, unless
  // the owner overrides that in writing the same way.
  const SCRIPT_BUDGET = 9 * 1024;
  const CART = /^cart\.[A-Za-z0-9_-]+\.js$/;

  // The one bundle.
  let cartUrl = null;
  if (js.length !== 1) {
    fail("V4", `expected exactly 1 .js in dist/, found ${js.length}${js.length ? `: ${js.map(rel).join(", ")}` : ""}`);
    fail("V4", "  The cart is the only client-side JavaScript on the site. If a feature");
    fail("V4", "  needs a second script, CLAUDE.md says it does not ship.");
  } else {
    const bundle = js[0];
    const name = basename(bundle);
    if (!CART.test(name)) {
      fail("V4", `the emitted script is ${name} — expected cart.<hash>.js`);
      fail("V4", "  astro.config.mjs names it. An unnamed chunk means the naming plugin");
      fail("V4", "  stopped matching, and the count above stops meaning 'the cart'.");
    }
    const size = bytes(bundle);
    if (size > SCRIPT_BUDGET) {
      fail("V4", `${rel(bundle)} is ${size} bytes against a ${SCRIPT_BUDGET} budget`);
    }
    cartUrl = `/${rel(bundle).replace(/^dist\//, "")}`;
    console.log(`  V4  the one script    ${name}  ${size} bytes / ${SCRIPT_BUDGET}  ${size <= SCRIPT_BUDGET ? "within budget" : "OVER"}`);
  }

  // Every page carries a reference to that bundle and nothing else executable.
  const TAG = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  let referencing = 0;
  for (const page of html) {
    const source = readFileSync(page, "utf8");
    const tags = [...source.matchAll(TAG)];

    /* ONE DATA BLOCK, AND IT IS NOT A SCRIPT. phase-1-contact added the
     * Organization JSON-LD to the shell. A browser never executes
     * application/ld+json, so it is outside what this check counts — but the
     * exemption is held as tightly as the rule it sits inside: one block per
     * page at most, it must parse as JSON, and it must match LD_SHAPE above —
     * the Organization block lib/site.ts builds, key for key at every depth.
     * A second block, a Product, a rating, or anything that does not parse
     * fails here, so this cannot become the route by which a page grows
     * executable or claim-making markup of its own. */
    let ldBlocks = 0;
    for (const [, attrs, body] of tags) {
      if (/(?:^|\s)type=["']application\/ld\+json["']/i.test(attrs ?? "")) {
        ldBlocks++;
        let data = null;
        try {
          data = JSON.parse(body);
        } catch {
          fail("V4", `${rel(page)} carries an application/ld+json block that does not parse`);
          continue;
        }
        for (const problem of ldViolations(data)) {
          fail("V4", `${rel(page)} ld+json: ${problem} — only the Organization block in LD_SHAPE is permitted`);
        }
        continue;
      }
      if (body.trim() !== "") {
        fail("V4", `${rel(page)} carries an inline <script> body — a page references the bundle, never inlines it`);
        continue;
      }
      const src = /(?:^|\s)src=["']([^"']+)["']/.exec(attrs);
      if (!src) {
        fail("V4", `${rel(page)} has a <script> with neither a body nor a src`);
        continue;
      }
      if (cartUrl && src[1] !== cartUrl) {
        fail("V4", `${rel(page)} loads ${src[1]} — the only script any page may load is ${cartUrl}`);
      }
    }

    if (ldBlocks > 1) fail("V4", `${rel(page)} carries ${ldBlocks} ld+json blocks — one Organization block per page`);

    const srcs = tags.filter(([, , body]) => body.trim() === "").length;
    if (srcs > 1) fail("V4", `${rel(page)} loads ${srcs} scripts — one file, referenced once`);
    if (srcs === 1) referencing++;
  }

  if (cartUrl && referencing !== html.length) {
    fail("V4", `${referencing} of ${html.length} pages reference the cart`);
    fail("V4", "  The order count is in the shell, so it is on every page or it is lying");
    fail("V4", "  on the ones it is missing from. One bundle, one URL, every page.");
  }

  if (fonts.length !== 2) fail("V4", `expected 2 woff2 in dist/, found ${fonts.length}`);

  // Shared cost every page pays: the fonts, any stylesheet not inlined, and now
  // the cart — every page loads it, so every page is charged for it.
  const shared = files
    .filter((f) => f.endsWith(".css") || f.endsWith(".woff2") || f.endsWith(".js"))
    .reduce((n, f) => n + bytes(f), 0);

  const sizeOf = (url) => {
    const f = join(DIST, url.replace(/^\//, ""));
    return url.startsWith("/") && existsSync(f) ? bytes(f) : 0;
  };

  console.log(
    `  V4  output            ${files.length} files, ${html.length} page(s), ${js.length} js, ${fonts.length} fonts, ${referencing}/${html.length} referencing`
  );
  for (const page of html) {
    const images = imageCost(readFileSync(page, "utf8"), sizeOf);
    const total = bytes(page) + shared + images;
    /* WHAT IS COUNTED AGAINST THESE TWO FIGURES. Pictures whose every candidate
     * URL and every sizes value match are charged once per page (imageCost).
     *
     * What it buys: the number is nearer what a buyer pays. Identical markup
     * selects the same file at the same viewport, and a browser downloads one
     * URL once.
     *
     * What it costs: a repeated picture no longer shows in the figure, so a page
     * can show one twice without this report moving.
     *
     * Why it is not a loosening: both figures stand where they were, and nothing
     * that can cost a second download is merged. The same file under a different
     * sizes value is still charged twice, because a screen can resolve the two
     * to different widths. That errs high on a product page whose second copy a
     * phone never fetches, which is the direction to err in. */
    const budget = rel(page) === "dist/index.html" ? 500_000 : 1_000_000;
    const ok = total <= budget;
    if (!ok) {
      fail("V4", `${rel(page)} is ${total} bytes against a ${budget} budget`);
      if (images) fail("V4", `  ${images} of that is photography. Fewer images on the page, not a bigger budget.`);
    }
    console.log(
      `      ${rel(page).padEnd(24)} ${String(total).padStart(7)} bytes / ${budget}` +
        `${images ? ` (${images} images)` : ""}  ${ok ? "within budget" : "OVER"}`
    );
  }
}

/* ---------- V12 — no link on this site goes nowhere ----------
 *
 * Every internal href in the built output has to resolve to something that was
 * actually built.
 *
 * This is not a tidiness check. The nav and the footer carried links to
 * /delivery, /contact, /about, /privacy and /track from step 2 onward, and all
 * five 404'd until step 10 — for eight steps, on a site whose entire premise is
 * that a buyer arrives suspicious and every unverifiable thing is a liability.
 * A dead link is the cheapest possible confirmation that a shop is abandoned,
 * and nothing in the build was unhappy about it: Astro does not know which
 * hrefs a template invented, and the pages rendered perfectly.
 *
 * So the check is against dist/, after the build, where a link either lands on a
 * file or does not. Mailto, tel, WhatsApp and anything off-origin are somebody
 * else's to keep alive; fragments resolve to the page they sit on.
 */

if (existsSync(DIST)) {
  const pages = walkAll(DIST).filter((f) => f.endsWith(".html"));
  const assets = new Set(
    walkAll(DIST).map((f) => "/" + rel(f).replace(/^dist\//, ""))
  );

  /* A path is reachable if it was built as a file, or as a directory index. */
  const reachable = (path) => {
    const clean = path.replace(/[?#].*$/, "");
    if (clean === "/") return assets.has("/index.html");
    const trimmed = clean.replace(/\/$/, "");
    return (
      assets.has(clean) ||
      assets.has(trimmed) ||
      assets.has(`${trimmed}.html`) ||
      assets.has(`${trimmed}/index.html`)
    );
  };

  const HREF = /<a\s[^>]*href=["']([^"']+)["']/gi;
  const dead = [];
  let checked = 0;

  for (const page of pages) {
    const source = readFileSync(page, "utf8");
    for (const [, href] of source.matchAll(HREF)) {
      /* Off-origin, and the schemes a page hands to the device rather than to
         the server. None of them is ours to keep alive. */
      if (/^(https?:|mailto:|tel:|sms:|whatsapp:|\/\/)/i.test(href)) continue;
      /* A fragment resolves to the page it is written on. */
      if (href.startsWith("#")) continue;
      if (!href.startsWith("/")) continue;

      checked++;
      if (!reachable(href)) dead.push(`${rel(page)} -> ${href}`);
    }
  }

  for (const d of new Set(dead)) fail("V12", `dead link  ${d}`);
  if (dead.length) {
    fail("V12", "  A link that goes nowhere is the cheapest confirmation a buyer can");
    fail("V12", "  get that a shop is abandoned. Build the page or drop the link.");
  }

  console.log(
    `  V12 internal links    ${checked} checked across ${pages.length} page(s)` +
      `${dead.length === 0 ? ", none dead" : `, ${new Set(dead).size} dead`}`
  );
}

/* ---------- V13 — the sitemap, the canonicals and robots.txt agree ----------
 *
 * Four artefacts describe which pages this site has and which are worth
 * indexing: the sitemap, the canonical link on each page, robots.txt, and the
 * noindex meta. THREE OF THEM ARE MAINTAINED BY HAND, and they are exactly the
 * kind of list this repo has already been caught keeping badly — V12 exists
 * because the nav carried five links to pages nobody had built, for eight steps,
 * with every gate green.
 *
 * A sitemap has the same failure and a quieter one. A URL in it that was never
 * built is a 404 handed to a crawler on purpose. A page missing from it is
 * invisible in the one way nobody thinks to check, because the site looks
 * perfect to anyone already on it. Neither shows up in a browser.
 *
 * So the four are asserted against each other and against what is actually in
 * dist/, rather than any of them being trusted:
 *
 *   every built page is in the sitemap, unless robots.txt closes it or it is an
 *   unlisted product's page (V24)
 *   every sitemap URL was built — the V12 rule, on the crawler's copy
 *   every canonical points at the page it is written on
 *   a page robots.txt disallows carries noindex, and only those do
 *
 * ALL OF IT WAITS ON THE DOMAIN, and that is checked rather than assumed: with
 * src/data/site.json's `url` null there is no honest absolute URL to write, so
 * the correct output is an empty urlset, no canonical anywhere and no Sitemap
 * line. Half of it appearing would mean something emitted a hostname it invented.
 *
 * ONE FILE IS NOT A PAGE, AND IT IS HELD TO ITS OWN RULE INSTEAD. dist/404.html
 * (phase-2-domain-crawl) is the body Cloudflare Pages sends with a real 404 at
 * every address that does not exist. It has no address of its own, so the
 * three per-page rules above would each be wrong about it: listing /404 in the
 * sitemap invites a crawler to an error, a canonical on it names /404 as the
 * true address of whatever was mistyped, and closing it in robots.txt would be
 * a Disallow line for a path nobody links to. So it is taken out of `built` and
 * out of the per-page loop, and asserted directly: it must exist — without it
 * Pages falls back to serving the homepage with 200 at every unknown path,
 * which was the soft 404 this file was added to end — it carries no canonical
 * and no og:url, and the sitemap does not name it. The exemption is by exact
 * filename, so it cannot be widened by adding another page.
 */

if (existsSync(DIST)) {
  const siteData = JSON.parse(readFileSync(join(SRC, "data", "site.json"), "utf8"));
  const base = typeof siteData.url === "string" && siteData.url.trim() !== ""
    ? siteData.url.trim().replace(/\/+$/, "")
    : null;

  const sitemapPath = join(DIST, "sitemap.xml");
  const robotsPath = join(DIST, "robots.txt");

  if (!existsSync(sitemapPath)) fail("V13", "dist/sitemap.xml was not built");
  if (!existsSync(robotsPath)) fail("V13", "dist/robots.txt was not built");

  if (existsSync(sitemapPath) && existsSync(robotsPath)) {
    /* Counted so the summary line cannot report agreement while listing
       disagreements underneath it. */
    const before = failures.length;
    const sitemap = readFileSync(sitemapPath, "utf8");
    const robots = readFileSync(robotsPath, "utf8");

    /* The not-found body, asserted on its own terms — see the header above. */
    const notFound = join(DIST, "404.html");
    if (!existsSync(notFound)) {
      fail("V13", "dist/404.html was not built — Cloudflare Pages will serve the homepage with 200 at every unknown path");
    } else {
      const page404 = readFileSync(notFound, "utf8");
      if (/<link\s[^>]*rel=["']canonical["']/i.test(page404)) fail("V13", "dist/404.html carries a canonical — it has no address of its own");
      if (/<meta\s[^>]*property=["']og:url["']/i.test(page404)) fail("V13", "dist/404.html carries og:url — it has no address of its own");
    }
    if (/<loc>[^<]*\/404(\.html)?\/?<\/loc>/.test(sitemap)) fail("V13", "the sitemap names /404 — a crawler is being invited to an error");

    const isNotFound = (f) => rel(f) === "dist/404.html";

    /* The pages actually built, as the paths a crawler would ask for. */
    const built = walkAll(DIST)
      .filter((f) => f.endsWith(".html") && !isNotFound(f))
      .map((f) => "/" + rel(f).replace(/^dist\//, "").replace(/index\.html$/, "").replace(/\/$/, ""))
      .map((p) => (p === "" ? "/" : p));

    /* robots.txt is the declaration of what is closed. It is read rather than
       restated here, so this check cannot drift from it the way a second copy
       of the list would — which is the whole failure being guarded against. */
    const closed = [...robots.matchAll(/^Disallow:\s*(\S+)\s*$/gim)].map((m) => m[1]);
    if (closed.length === 0) fail("V13", "robots.txt closes nothing — /order-received must not be crawlable");

    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

    if (base === null) {
      /* Nothing may have invented a hostname. */
      if (locs.length) fail("V13", `site.json url is null but the sitemap names ${locs.length} URL(s)`);
      if (/^Sitemap:/im.test(robots)) fail("V13", "site.json url is null but robots.txt carries a Sitemap line");
      for (const page of walkAll(DIST).filter((f) => f.endsWith(".html"))) {
        if (/<link\s[^>]*rel=["']canonical["']/i.test(readFileSync(page, "utf8"))) {
          fail("V13", `site.json url is null but ${rel(page)} carries a canonical`);
        }
      }
    } else {
      if (!robots.includes(`Sitemap: ${base}/sitemap.xml`)) {
        fail("V13", "robots.txt does not point at the sitemap");
      }

      /* A test product is never invited to a crawler. V21 asks the same of every
         listing; this is the sitemap half, where V13 already reads the file. */
      for (const slug of TEST_SLUGS) {
        if (locs.some((loc) => loc.endsWith(`/products/${slug}`))) fail("V13", `the sitemap names the test product  /products/${slug}`);
      }

      const listed = new Set();
      for (const loc of locs) {
        if (!loc.startsWith(`${base}/`) && loc !== `${base}/`) {
          fail("V13", `sitemap URL is off-host, and Search Console rejects the file whole  ${loc}`);
          continue;
        }
        const path = loc.slice(base.length) || "/";
        listed.add(path === "" ? "/" : path);
        /* The V12 rule, on the copy handed to a crawler. */
        if (!built.includes(path)) fail("V13", `sitemap names a page that was never built  ${path}`);
        if (closed.includes(path)) fail("V13", `sitemap invites a crawler to a path robots.txt disallows  ${path}`);
      }

      for (const path of built) {
        /* An unlisted product's page is built and reachable and deliberately not
           offered to a crawler. V24 asserts the other direction. */
        const unlistedPage = UNLISTED_SLUGS.some((slug) => path === `/products/${slug}`);
        if (!closed.includes(path) && !listed.has(path) && !unlistedPage) {
          fail("V13", `built page is in no sitemap, so nothing will find it  ${path}`);
        }
      }
    }

    /* The canonical on each page, and the noindex that has to match robots.txt.
       Both are per-page, so both are read from the page rather than assumed. */
    let canonicals = 0;
    for (const page of walkAll(DIST).filter((f) => f.endsWith(".html") && !isNotFound(f))) {
      const source = readFileSync(page, "utf8");
      const path = ("/" + rel(page).replace(/^dist\//, "").replace(/index\.html$/, "").replace(/\/$/, "")) || "/";
      const self = path === "" ? "/" : path;

      const found = [...source.matchAll(/<link\s[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]);
      if (found.length > 1) fail("V13", `${rel(page)} carries ${found.length} canonical links`);
      if (base !== null) {
        if (found.length === 0) fail("V13", `${rel(page)} has no canonical`);
        else if (found[0] !== `${base}${self === "/" ? "/" : self}`) {
          fail("V13", `${rel(page)} canonical points elsewhere  ${found[0]} (page is ${self})`);
        }
        canonicals += found.length;
      }

      const noindex = /<meta\s[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(source);
      if (closed.includes(self) && !noindex) {
        fail("V13", `robots.txt disallows ${self} but the page does not say noindex — a crawler that found the URL another way will index it`);
      }
      /* A test product's page is the one deliberate exception, and it is the
         opposite of the robots.txt rule for the order pages: it says noindex and is
         NOT disallowed. A Disallow would publish the slug in a public file and stop
         a crawler fetching the page, which is how it would never see the noindex. V21
         requires the noindex. */
      const testPage = TEST_SLUGS.some((slug) => self === `/products/${slug}`);
      if (!closed.includes(self) && noindex && !testPage) {
        fail("V13", `${self} says noindex but robots.txt does not close it — one of the two is wrong`);
      }
      if (closed.includes(self) && testPage) {
        fail("V13", `robots.txt disallows the test product ${self} — that publishes the slug and hides the noindex from crawlers`);
      }
    }

    const broke = failures.length - before;
    console.log(
      base === null
        ? `  V13 sitemap           domain unset — no sitemap URLs, canonicals or Sitemap line` +
          `${broke ? `, and ${broke} that should not be there` : ", as intended"}`
        : `  V13 sitemap           ${locs.length} URL(s), ${built.length} page(s) built, ` +
          `${closed.length} closed, ${canonicals} canonical(s), ` +
          `${broke ? `${broke} disagreement(s)` : "all agree"}`
    );
  }
}

/* ---------- V13b — the preview is not indexable, and that is temporary ----------
 *
 * A note rather than a check, because there is nothing here to be right or wrong
 * about: a site-wide noindex is correct until the shop launches for search and
 * wrong from that day, and the difference between those two is a decision made
 * outside this repo. No gate can see it.
 *
 * So it is reported on every build instead. The failure being guarded against is
 * not a bad header, it is a correct header nobody remembers to remove — which
 * would leave the real shop unfindable, silently, with every gate green. That is
 * the same shape as the five dead nav links V12 exists for, and it is why this
 * prints even though it never fails.
 */

if (existsSync(DIST)) {
  const headersPath = join(DIST, "_headers");
  if (existsSync(headersPath)) {
    const headers = readFileSync(headersPath, "utf8");
    if (/^\s*X-Robots-Tag:\s*[^\n]*noindex/im.test(headers)) {
      notes.push(
        "dist/_headers carries a site-wide X-Robots-Tag: noindex. NOTHING ON THIS SITE\n" +
          "        CAN BE INDEXED while it is there, which is intended until the shop\n" +
          "        launches for search and wrong from that day. Delete the block in\n" +
          "        public/_headers at launch, and do not submit the sitemap to Search\n" +
          "        Console before then."
      );
    }
  }
}

/* ---------- V14 — images: reserved space, real files, and a ceiling ----------
 *
 * Three failures that share one property: none of them is visible from here. The
 * build is happy, the gates are green, the page renders, and the cost lands on a
 * buyer in Nairobi on a metered bundle who never tells anyone.
 *
 * WIDTH AND HEIGHT ON EVERY <img>. Without them the browser reserves no space
 * until the bytes arrive, and everything under the image jumps when they do. On
 * a product page that is the price, the docket and the add-to-order button
 * moving under a thumb mid-tap. On a fast connection you will never see it; on
 * the connections this site is built for it is most of the first second. The
 * attributes cost nothing and are already in products.json, read off the encoded
 * file — a component cannot guess them, which is why they live in the data.
 *
 * EVERY IMAGE URL RESOLVES. Gallery.astro derives five of each photograph's six
 * URLs from the sixth by pattern, and its RENDITIONS list is a copy of WIDTHS in
 * scripts/images.mjs. Duplicated constants drift; so this resolves what the page
 * actually emits against what is actually in dist/, which catches the drift, a
 * typo, and a rendition that was pruned while a page still pointed at it. It is
 * V12's argument applied to images, and the stakes are higher: a dead link is
 * discovered by clicking, a dead <img> is a broken picture on the page whose job
 * is to prove there is a real product behind it.
 *
 * 200KB PER FILE. The homepage budget is 500KB and any page 1MB, and those are
 * pass/fail in CLAUDE.md rather than aspirations. One careless export — a
 * 4000px master dropped into public/img/, a quality setting nudged up — spends
 * the whole homepage on one photograph. scripts/images.mjs already refuses to
 * write a file over this, so reaching this check means a file arrived some other
 * way, which is exactly the case a script cannot guard.
 *
 * The ceiling is on public/ rather than dist/ on purpose: that is where the file
 * enters the repo and where it will be committed, and catching it after it is
 * already in git history is catching it too late.
 */

{
  const IMAGE = /\.(avif|webp|png|jpe?g|gif|svg)$/i;
  const IMG_DIR = join(ROOT, "public", "img");
  const CEILING = 200 * 1024;

  /* ---- the ceiling, on the source of truth ---- */

  let heaviest = 0;
  let counted = 0;

  if (existsSync(IMG_DIR)) {
    for (const file of walkAll(IMG_DIR)) {
      const size = statSync(file).size;
      counted++;
      heaviest = Math.max(heaviest, size);
      if (size > CEILING) {
        fail("V14", `${rel(file)} is ${size} bytes against a ${CEILING} ceiling`);
        fail("V14", "  One photograph must not spend the homepage's whole 500KB budget.");
        fail("V14", "  Re-run scripts/images.mjs rather than hand-placing a file here.");
      }
    }
  }

  console.log(
    `  V14 image ceiling     ${counted} file(s) in public/img/` +
      `${counted ? `, heaviest ${heaviest} bytes / ${CEILING}` : ""}`
  );

  /* ---- what the built pages actually ask for ---- */

  if (existsSync(DIST)) {
    const built = new Set(walkAll(DIST).map((f) => "/" + rel(f).replace(/^dist\//, "")));
    const pages = walkAll(DIST).filter((f) => f.endsWith(".html"));

    let imgs = 0;
    let urls = 0;
    const missing = new Set();

    for (const page of pages) {
      const html = readFileSync(page, "utf8");

      for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
        imgs++;
        for (const attr of ["width", "height"]) {
          if (!new RegExp(`\\s${attr}=`).test(tag)) {
            fail("V14", `${rel(page)}  <img> with no ${attr} — nothing reserves its space`);
            fail("V14", "  Every photograph's real dimensions are in products.json. Use them.");
          }
        }
        if (!/\salt=/.test(tag)) {
          fail("V14", `${rel(page)}  <img> with no alt — say what the photograph shows`);
        }
      }

      /* src on <img>, and every candidate in every srcset on <img> and <source>.
         A srcset the browser never picks on this device is still one it will
         pick on another. */
      const candidates = [];
      for (const [, src] of html.matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)) candidates.push(src);
      for (const [, set] of html.matchAll(/\ssrcset=["']([^"']+)["']/gi)) {
        for (const part of set.split(",")) {
          const url = part.trim().split(/\s+/)[0];
          if (url) candidates.push(url);
        }
      }

      for (const url of candidates) {
        if (/^(https?:|data:|\/\/)/i.test(url)) continue;
        if (!url.startsWith("/")) continue;
        urls++;
        if (!built.has(url)) missing.add(`${rel(page)} -> ${url}`);
      }
    }

    for (const m of missing) fail("V14", `image not built  ${m}`);
    if (missing.size) {
      fail("V14", "  A broken photograph on a product page is worse than a missing one:");
      fail("V14", "  it says the shop is neglected rather than that the shoot has not happened.");
      fail("V14", "  Check RENDITIONS in Gallery.astro against WIDTHS in scripts/images.mjs,");
      fail("V14", "  and V27 for which widths each photograph or render is meant to have.");
    }

    console.log(
      `  V14 rendered images   ${imgs} <img> across ${pages.length} page(s), ` +
        `${urls} URL(s) resolved${missing.size ? `, ${missing.size} missing` : ""}` +
        `${imgs === 0 ? " — every product still renders light" : ""}`
    );
  }

  /* A rendition in public/img/ that no page references is weight in the repo and
     in the deploy, paying for nothing. The prune in scripts/images.mjs handles
     the ordinary case — a re-shoot supersedes the old hash — so this is the
     case the prune cannot see: a product whose photos array was emptied, or a
     file placed here by hand. A note, not a failure: the file is harmless where
     a broken reference is not, and there is a legitimate window where a
     photograph is committed just before the data that points at it. */
  if (existsSync(IMG_DIR) && existsSync(DIST)) {
    const referenced = new Set();
    for (const page of walkAll(DIST).filter((f) => f.endsWith(".html"))) {
      const html = readFileSync(page, "utf8");
      for (const [, src] of html.matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)) referenced.add(src);
      for (const [, set] of html.matchAll(/\ssrcset=["']([^"']+)["']/gi)) {
        for (const part of set.split(",")) referenced.add(part.trim().split(/\s+/)[0]);
      }
    }
    const orphans = walkAll(IMG_DIR)
      .map((f) => "/" + rel(f).replace(/^public\//, ""))
      .filter((u) => IMAGE.test(u) && !referenced.has(u));
    if (orphans.length) {
      notes.push(
        `${orphans.length} file(s) in public/img/ are referenced by no built page:\n` +
          orphans.map((o) => `          ${o}`).join("\n") +
          "\n        Weight in the repo and in the deploy, paying for nothing. Delete them, or\n" +
          "        re-run scripts/images.mjs for the product they belong to."
      );
    }
  }
}

/* ---------- V15 — links to Facebook and Instagram are the ones site.json names ----------
 *
 * The footer links to the shop's own Facebook and Instagram pages. lib/site.ts
 * refuses a bad value in site.json at build time; this is the other half, on
 * what was actually built, because a template could still spell a URL of its
 * own, or drop the rel, and the page would look exactly the same.
 *
 *   every <a> to facebook.com or instagram.com has an href equal, character
 *     for character, to a value in site.json `social`
 *   it carries rel with both noopener and noreferrer, and no target
 *   every set value is linked from every page that has the footer
 *   no href anywhere in dist/ contains fbclid or utm_
 *
 * The last line is the one that matters most. A tracking parameter looks and
 * works exactly like a clean link, which is how the one this list started from
 * arrived with ?fbclid= on the end, and /privacy says this site carries no
 * tracking.
 */

const SOCIAL_HOST = /^https?:\/\/([a-z0-9-]+\.)*(facebook\.com|instagram\.com|fb\.com|fb\.me|instagr\.am)([/?#:]|$)/i;
const attrOf = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
};

/** Every way a set of pages departs from the rules above. pages: [{ name, html }]. */
function socialViolations(pages, expected) {
  const out = [];
  for (const { name, html } of pages) {
    for (const [, href] of html.matchAll(/\shref\s*=\s*["']([^"']*)["']/gi)) {
      if (/fbclid|utm_/i.test(href)) out.push(`${name}  href carries a tracking parameter  ${href}`);
    }
    for (const [tag] of html.matchAll(/<a\b[^>]*>/gi)) {
      const href = attrOf(tag, "href");
      if (href === null || !SOCIAL_HOST.test(href)) continue;
      if (!expected.includes(href)) out.push(`${name}  href is not a value in site.json social  ${href}`);
      const rels = (attrOf(tag, "rel") ?? "").toLowerCase().split(/\s+/);
      if (!rels.includes("noopener") || !rels.includes("noreferrer")) {
        out.push(`${name}  ${href} needs rel="noopener noreferrer"`);
      }
      if (attrOf(tag, "target") !== null) out.push(`${name}  ${href} carries target — a plain link opens in place`);
    }
    /* Only what sits inside the footer counts as the footer linking it. A link
       the page body happens to carry would otherwise hide a footer that lost
       its social nav. */
    const footer = html.match(/<footer\b[\s\S]*?<\/footer>/i);
    if (footer) {
      const hrefs = [...footer[0].matchAll(/<a\b[^>]*>/gi)].map(([tag]) => attrOf(tag, "href"));
      for (const want of expected) {
        if (!hrefs.includes(want)) out.push(`${name}  footer does not link ${want}`);
      }
    }
  }
  return out;
}

{
  const siteData = JSON.parse(readFileSync(join(SRC, "data", "site.json"), "utf8"));
  const expected = Object.values(siteData.social ?? {}).filter((v) => typeof v === "string");

  /* Self-test. A check that has never been seen to fail is a comment. */
  const FB = "https://www.facebook.com/profile.php?id=61583976851603";
  const IG = "https://www.instagram.com/momentaura.9/";
  const link = (href, rel = ' rel="noopener noreferrer"') => `<a href="${href}"${rel}>x</a>`;
  const page = (...links) => `<footer>${links.join("")}</footer>`;
  const cases = [
    ["the shipped footer", page(link(FB), link(IG)), null],
    ["fbclid on the Instagram link", page(link(FB), link(`${IG}?fbclid=abc`)), "tracking parameter"],
    ["utm_ on an internal link", page(link(FB), link(IG), link("/about?utm_source=x")), "tracking parameter"],
    ["a URL site.json does not name", page(link(FB), link(IG), link("https://instagram.com/momentaura.9/")), "not a value in site.json"],
    ["noreferrer missing", page(link(FB), link(IG, ' rel="noopener"')), "needs rel"],
    ["target on the link", page(link(FB), link(IG, ' rel="noopener noreferrer" target="_blank"')), "carries target"],
    ["a footer missing one", page(link(FB)), "does not link"],
    ["both links in the body, an empty footer", `<main>${link(FB)}${link(IG)}</main><footer></footer>`, "footer does not link"],
  ];
  let ok = 0;
  for (const [label, html, mustSay] of cases) {
    const found = socialViolations([{ name: "fixture", html }], [FB, IG]);
    if (mustSay === null ? found.length === 0 : found.some((m) => m.includes(mustSay))) ok++;
    else fail("V15", `self-test: ${label} should ${mustSay === null ? "pass" : `fail with "${mustSay}"`}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V15 social self-test  ${ok}/${cases.length} fixtures behave (1 passes, ${cases.length - 1} fail by name)`);

  if (existsSync(DIST)) {
    const pages = walkAll(DIST)
      .filter((f) => f.endsWith(".html"))
      .map((f) => ({ name: rel(f), html: readFileSync(f, "utf8") }));
    const found = socialViolations(pages, expected);
    for (const v of found) fail("V15", v);
    console.log(
      `  V15 social links      ${expected.length} in site.json, ${pages.length} page(s), ` +
        `${found.length === 0 ? "every link matches, no tracking parameters" : `${found.length} violation(s)`}`
    );
  }
}

/* ---------- V16 — every category is declared, and every category page sells something ----------
 *
 * Which categories exist is derived from products.json; their names, lines and
 * order are declared in CATEGORY_COPY in src/lib/products.ts. products.ts already
 * throws at build time on a category it has no entry for. This is the same rule
 * read from the outside, plus the half the build cannot see: what was emitted.
 *
 *   every category in products.json is a key of CATEGORY_COPY
 *   every category with products has a built page at dist/<slug>/index.html
 *   every built category page carries at least one product card
 *
 * The last line is the one that matters. A declared category with no products
 * must get no page — a heading, one line and an empty grid is a dead end on a
 * site whose buyer arrives looking for signs the shop is abandoned — and nothing
 * else in this file would notice one being built. V12 only asks whether a link
 * resolves; an empty page resolves perfectly.
 */

/** Every way the categories depart from the rules above.
 *  declared: CATEGORY_COPY keys. inData: categories that hold a LISTED product.
 *  pages: [{ slug, html }] for every declared slug, html null when not built.
 *  everyInData: every category products.json uses, listed or not, which is what
 *  the "declared" rule reads; it defaults to inData. */
/** The categories that hold a LISTED product: a photograph, and not a test product.
 *  Written once so the check and its fixtures cannot disagree about it. */
const listedCategories = (data) => [
  ...new Set(
    data.filter((p) => Array.isArray(p.photos) && p.photos.length > 0 && p.test !== true).map((p) => p.category)
  ),
];

function categoryViolations(declared, inData, pages, everyInData = inData) {
  const out = [];
  for (const slug of everyInData) {
    if (!declared.includes(slug)) out.push(`category "${slug}" is in products.json but not declared in CATEGORY_COPY`);
  }
  for (const { slug, html } of pages) {
    if (html === null) {
      if (inData.includes(slug)) out.push(`category "${slug}" has products but no built page`);
      continue;
    }
    /* Built with nothing in the data behind it. A card on such a page would be
       one the data does not account for, so a card does not excuse it. */
    if (!inData.includes(slug)) {
      out.push(`category "${slug}" has no products but has a built page`);
      continue;
    }
    if (!/<article\b[^>]*\sclass\s*=\s*["'](?:[^"']*\s)?card(?:\s[^"']*)?["']/i.test(html)) {
      out.push(`category "${slug}" page has no product card`);
    }
  }
  return out;
}

{
  const source = readFileSync(join(SRC, "lib", "products.ts"), "utf8");
  const block = source.match(/const CATEGORY_COPY\b[^=]*=\s*\{([\s\S]*?)\n\};/);
  const declared = block ? [...block[1].matchAll(/^\s*(?:"([^"]+)"|([A-Za-z0-9_-]+))\s*:\s*\{/gm)].map((m) => m[1] ?? m[2]) : [];
  if (declared.length === 0) fail("V16", "no CATEGORY_COPY entries found in src/lib/products.ts — the block moved and this check is blind");

  const data = JSON.parse(readFileSync(join(SRC, "data", "products.json"), "utf8"));
  /* "Has products" means has a LISTED product: photos.length > 0 and not a test
     product, the definition in src/lib/products.ts isListed. That file is the source of truth and the two
     must change together. A product with no photograph is still built at
     /products/<slug> but is listed nowhere, so a category holding only such
     products has no page, and must not be required to. The declared-in-CATEGORY_COPY
     rule still reads every category in the data, listed or not. */
  const everyInData = [...new Set(data.map((p) => p.category))];
  const inData = listedCategories(data);

  /* Self-test. A check that has never been seen to fail is a comment. */
  const card = `<article class="card" data-system="light"><a href="/products/x">x</a></article>`;
  const testFixture = [
    { category: "hoodies", photos: ["p"] },
    { category: "t-shirts", photos: ["p"], test: true },
  ];
  const cases = [
    ["the shipped shape: one declared, one empty and unbuilt", ["hoodies", "watches"], ["hoodies"], [{ slug: "hoodies", html: card }, { slug: "watches", html: null }], null],
    ["a category nobody declared", ["hoodies"], ["hoodies", "scarves"], [{ slug: "hoodies", html: card }], `"scarves" is in products.json but not declared`],
    ["an empty category given a page", ["hoodies", "watches"], ["hoodies"], [{ slug: "hoodies", html: card }, { slug: "watches", html: "<main><div class=\"grid\"></div></main>" }], `"watches" has no products but has a built page`],
    ["an empty category given a page that still carries a card", ["hoodies", "watches"], ["hoodies"], [{ slug: "hoodies", html: card }, { slug: "watches", html: card }], `"watches" has no products but has a built page`],
    ["a category with products and no page", ["hoodies"], ["hoodies"], [{ slug: "hoodies", html: null }], `"hoodies" has products but no built page`],
    ["a card class that only contains the word", ["hoodies"], ["hoodies"], [{ slug: "hoodies", html: `<article class="card__meta">` }], `"hoodies" page has no product card`],
    /* The two cases the fourth argument exists for: everyInData is every category
       in the data, inData only those holding a listed product. */
    ["a declared category holding only unlisted products needs no page", ["hoodies", "bucket-hats"], ["hoodies"], [{ slug: "hoodies", html: card }, { slug: "bucket-hats", html: null }], null, ["hoodies", "bucket-hats"]],
    ["an undeclared category present only on unlisted products", ["hoodies"], ["hoodies"], [{ slug: "hoodies", html: card }], `"scarves" is in products.json but not declared`, ["hoodies", "scarves"]],
    /* A test product with a photograph is still not listed: its category is not
       "with products" because of it, so it needs no page, and a page built for it
       is a leak. */
    ["a category holding only a test product with a photograph needs no page", ["hoodies", "t-shirts"], listedCategories(testFixture), [{ slug: "hoodies", html: card }, { slug: "t-shirts", html: null }], null, ["hoodies", "t-shirts"]],
    ["a category held only by a test product that was given a page", ["hoodies", "t-shirts"], listedCategories(testFixture), [{ slug: "hoodies", html: card }, { slug: "t-shirts", html: card }], `"t-shirts" has no products but has a built page`, ["hoodies", "t-shirts"]],
    ["a category held by a test product AND a listed one still needs its page", ["t-shirts"], listedCategories([...testFixture, { category: "t-shirts", photos: ["p"] }]), [{ slug: "t-shirts", html: null }], `"t-shirts" has products but no built page`],
  ];
  let ok = 0;
  for (const [label, d, i, p, mustSay, every] of cases) {
    const found = categoryViolations(d, i, p, every);
    if (mustSay === null ? found.length === 0 : found.some((m) => m.includes(mustSay))) ok++;
    else fail("V16", `self-test: ${label} should ${mustSay === null ? "pass" : `fail with ${mustSay}`}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V16 category self-test ${ok}/${cases.length} fixtures behave (${cases.filter((c) => c[4] === null).length} pass, ${cases.filter((c) => c[4] !== null).length} fail by name)`);

  if (existsSync(DIST)) {
    const pages = declared.map((slug) => {
      const file = join(DIST, slug, "index.html");
      return { slug, html: existsSync(file) ? readFileSync(file, "utf8") : null };
    });
    const found = categoryViolations(declared, inData, pages, everyInData);
    for (const v of found) fail("V16", v);
    const built = pages.filter((p) => p.html !== null).length;
    console.log(
      `  V16 categories        ${declared.length} declared, ${inData.length} with a listed product, ${built} page(s) built, ` +
        `${found.length === 0 ? "every page has a card" : `${found.length} violation(s)`}`
    );
  }
}

/* ---------- V16 (audience half) — /for/<audience> says only what the data says ----------
 *
 * A listing for an audience is a claim to a buyer: these are for you. The data
 * is explicit (products.json "audience"), and the page is built from it, so this
 * reads the emitted HTML back against the data:
 *
 *   every audience that any product lists has a built page at dist/for/<a>/
 *   an audience nobody lists has no page
 *   a page lists only products whose audience includes it
 *   a product with an empty audience appears on neither page
 *   a page lists every product that includes it
 *
 * The third and fourth are the point. Nothing else in this file would notice a
 * product on a page it should not be on: the page builds, every link resolves,
 * and the card renders perfectly.
 */

/** pages: { gift: html|null }, one entry for every declared audience. */
function audienceViolations(declared, data, pages) {
  const out = [];
  /* "Wanted" means a LISTED product with that audience: isListedData, at the top
     of this file. A product with an audience and no photographs is built at
     /products/<slug> but listed nowhere, so no /for page may be required to carry
     it. It may not appear on one either: that is the last violation below. */
  for (const a of declared) {
    const html = pages[a] ?? null;
    const wanted = data.filter((p) => isListedData(p) && p.audience.includes(a)).map((p) => p.slug);
    if (html === null) {
      if (wanted.length > 0) out.push(`audience "${a}" has products but no built page`);
      continue;
    }
    if (wanted.length === 0) {
      out.push(`audience "${a}" has no products but has a built page`);
      continue;
    }
    const listed = [...html.matchAll(/<article\b[^>]*\sclass\s*=\s*["'](?:[^"']*\s)?card(?:\s[^"']*)?["'][\s\S]*?<a\b[^>]*\shref\s*=\s*["']\/products\/([^"'/?#]+)/gi)].map((m) => m[1]);
    for (const slug of listed) {
      const product = data.find((p) => p.slug === slug);
      if (!product) out.push(`/for/${a} lists "${slug}", which is not in products.json`);
      else if (!isListedData(product)) out.push(`/for/${a} lists "${slug}", which is not listed (no photographs, or a test product)`);
      else if (product.audience.length === 0) out.push(`/for/${a} lists "${slug}", whose audience is empty`);
      else if (!product.audience.includes(a)) out.push(`/for/${a} lists "${slug}", whose audience does not include "${a}"`);
    }
    for (const slug of wanted) {
      if (!listed.includes(slug)) out.push(`/for/${a} does not list "${slug}", whose audience includes "${a}"`);
    }
  }
  return out;
}

{
  const source = readFileSync(join(SRC, "lib", "products.ts"), "utf8");
  const m = source.match(/export const AUDIENCES\s*=\s*\[([^\]]*)\]/);
  const declared = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
  if (declared.length === 0) fail("V16", "no AUDIENCES found in src/lib/products.ts — the export moved and this check is blind");

  const data = JSON.parse(readFileSync(join(SRC, "data", "products.json"), "utf8"));

  const cardFor = (slug) => `<article class="card box"><a class="card__link" href="/products/${slug}">${slug}</a></article>`;
  const fx = [
    { slug: "tee", audience: ["men", "women"], photos: ["p"] },
    { slug: "cropped", audience: ["women"], photos: ["p"] },
    { slug: "hat", audience: [], photos: ["p"] },
    { slug: "bare", audience: ["women"], photos: [] },
    /* A test product with a photograph and an audience: still not listed. */
    { slug: "testy", audience: ["men", "women"], photos: ["p"], test: true },
  ];
  const good = { men: cardFor("tee"), women: cardFor("tee") + cardFor("cropped") };
  const cases = [
    ["the shipped shape", good, null],
    ["a women-only product on the men page", { ...good, men: cardFor("tee") + cardFor("cropped") }, `/for/men lists "cropped"`],
    ["an empty-audience product on a page", { ...good, women: good.women + cardFor("hat") }, `"hat", whose audience is empty`],
    ["a product the data does not have", { ...good, men: good.men + cardFor("ghost") }, `"ghost", which is not in products.json`],
    ["a listed product missing from its page", { ...good, women: cardFor("tee") }, `/for/women does not list "cropped"`],
    ["an audience with products and no page", { ...good, women: null }, `audience "women" has products but no built page`],
    ["an unlisted product with an audience is not required on its page", good, null],
    ["an unlisted product on a page", { ...good, women: good.women + cardFor("bare") }, `"bare", which is not listed`],
    ["a test product with a photograph is not required on its page", good, null],
    ["a test product with a photograph on a page", { ...good, men: good.men + cardFor("testy") }, `"testy", which is not listed`],
  ];
  let ok = 0;
  for (const [label, pages, mustSay] of cases) {
    const found = audienceViolations(["men", "women"], fx, pages);
    if (mustSay === null ? found.length === 0 : found.some((x) => x.includes(mustSay))) ok++;
    else fail("V16", `self-test: ${label} should ${mustSay === null ? "pass" : `fail with ${mustSay}`}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V16 audience self-test ${ok}/${cases.length} fixtures behave (${cases.filter((c) => c[2] === null).length} pass, ${cases.filter((c) => c[2] !== null).length} fail by name)`);

  if (existsSync(DIST)) {
    const pages = {};
    for (const a of declared) {
      const file = join(DIST, "for", a, "index.html");
      pages[a] = existsSync(file) ? readFileSync(file, "utf8") : null;
    }
    const found = audienceViolations(declared, data, pages);
    for (const v of found) fail("V16", v);
    const built = Object.values(pages).filter((h) => h !== null).length;
    console.log(
      `  V16 audiences         ${declared.length} declared, ${built} page(s) built, ` +
        `${found.length === 0 ? "every card is for its audience, none from an empty audience" : `${found.length} violation(s)`}`
    );
  }
}

/* ---------- V17 — a product page's thumbnail strip switches with no script ----------
 *
 * Gallery.astro switches a product page's photographs with a radio group: one
 * visually hidden radio per photograph, one <label> per thumbnail, one main
 * image per photograph shown by :checked. The first attempt used JavaScript
 * and broke the cart's byte budget, and nothing about this pattern fails
 * loudly when it drifts. A radio short and the last thumbnail does nothing; a
 * main image short and a thumbnail shows an empty frame; a lazy first image
 * and the LCP waits on layout. Every one of those builds, renders and passes
 * every other gate. So, in every built product page that carries a strip:
 *
 *   radios, labels and main images are equal in number, at least two
 *   every label points at one of those radios
 *   the first radio is checked — with none checked, every main image is
 *     display: none and the page opens on an empty frame
 *   every radio carries the same non-empty name — a missing name or a second
 *     one splits the group, two can be checked at once, and arrow keys stop
 *     moving between photographs
 *   the first main image is not lazy
 *   the only executable <script> is the cart — ld+json is data, never run,
 *   and V4 already holds it to the one Organization block
 *
 * The last line is V4's rule asked again on exactly the pages where a script
 * would be most tempting to add back.
 */

const CART_SRC = /^\/_astro\/cart\.[\w-]+\.js$/;
/* A class list containing the name as a whole word: "gallery__thumb" is not
   matched by "gallery__thumbs". attrOf is V15's, above. */
const hasClass = (tag, name) => (attrOf(tag, "class") ?? "").split(/\s+/).includes(name);
const attrIn = attrOf;
const STRIP = /<div\b[^>]*\sclass\s*=\s*["'](?:[^"']*\s)?gallery__thumbs(?:\s[^"']*)?["']/i;

/** pages: [{ name, html }]. Returns the violations, each naming its page. */
function stripViolations(pages) {
  const out = [];
  for (const { name, html } of pages) {
    if (!STRIP.test(html)) continue;

    const radios = [...html.matchAll(/<input\b[^>]*>/gi)].map(([t]) => t).filter((t) => hasClass(t, "gallery__radio"));
    const labels = [...html.matchAll(/<label\b[^>]*>/gi)].map(([t]) => t).filter((t) => hasClass(t, "gallery__thumb"));
    const slides = [...html.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi)].filter(([t]) => hasClass(t.slice(0, t.indexOf(">") + 1), "gallery__slide"));

    if (radios.length !== labels.length || labels.length !== slides.length) {
      out.push(`${name}  ${radios.length} radios, ${labels.length} labels, ${slides.length} main images — one of each per photograph`);
    }
    if (radios.length < 2) out.push(`${name}  a strip with ${radios.length} radio(s) — a strip switches between two or more`);

    if (radios.length && !/\schecked(?=[\s>=/])/i.test(radios[0])) {
      out.push(`${name}  the first radio is not checked — the page would open on an empty frame`);
    }
    const names = new Set(radios.map((t) => attrIn(t, "name") ?? ""));
    if (names.has("")) out.push(`${name}  a radio has no name — every radio in the strip shares one`);
    const named = [...names].filter((n) => n !== "");
    if (named.length > 1) out.push(`${name}  radios split across ${named.length} names (${named.join(", ")}) — every radio in the strip shares one`);

    const ids = new Set(radios.filter((t) => /\stype\s*=\s*["']radio["']/i.test(t)).map((t) => attrIn(t, "id")));
    for (const label of labels) {
      const target = attrIn(label, "for");
      if (!ids.has(target)) out.push(`${name}  thumbnail label for="${target}" points at no radio`);
    }

    /* The LCP candidate is the first main image the buyer can see. A product with a
       colour gallery of its own renders one gallery per colour and hides all but the
       first, and a hidden one is deferred on purpose: its images are lazy so the page
       does not pay for a colour nobody has chosen. So a slide inside a hidden
       data-colour-gallery is not the candidate. Where every gallery is visible, or there
       are no colour galleries, this is exactly the first main image as before. A page
       whose first colour has one photograph has no strip there and nothing to check. */
    /* "Inside" means a hidden wrapper that is still open at the slide, so the divs
       are counted open and closed. The nearest wrapper written earlier is not
       enough: a gallery shared by the colours without pictures stands after the
       closed, hidden ones, and is the first thing the buyer sees. */
    const inHiddenColour = (at) => {
      const open = [];
      for (const [tag] of html.slice(0, at).replace(/<!--[\s\S]*?-->/g, "").matchAll(/<\/?div\b[^>]*>/gi)) {
        if (tag.startsWith("</")) open.pop();
        else open.push(tag);
      }
      return open.some((t) => /\sdata-colour-gallery=/i.test(t) && /\shidden(?=[\s>=/])/i.test(t));
    };
    const seen = slides.filter((s) => !inHiddenColour(s.index));
    if (seen.length > 0) {
      const first = /<img\b[^>]*>/i.exec(seen[0][1]);
      if (!first) out.push(`${name}  the first main image has no <img>`);
      else if (attrIn(first[0], "loading") === "lazy") out.push(`${name}  the first main image is lazy — it is the LCP candidate`);
    }

    for (const [, attrs = "", body] of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      if (/(?:^|\s)type=["']application\/ld\+json["']/i.test(attrs)) continue;
      const src = attrIn(attrs, "src");
      if (body.trim() !== "" || src === null || !CART_SRC.test(src)) {
        out.push(`${name}  carries a script that is not the cart  ${src ?? "(inline)"}`);
      }
    }
  }
  return out;
}

{
  /* Self-test. A check that has never been seen to fail is a comment. */
  /* name null leaves the attribute off. The shipped shape checks the first. */
  const radio = (n, { checked, name }) =>
    `<input class="gallery__radio sr-only" type="radio"${name === null ? "" : ` name="${name}"`} id="photo-x-${n}"${checked ? " checked" : ""}>`;
  const label = (n) => `<label class="gallery__thumb" for="photo-x-${n}"><img src="/img/t.webp" alt="" width="3" height="4"></label>`;
  const slide = (lazy) => `<picture class="gallery__slide"><img class="gallery__img" src="/img/m.webp" alt="m" width="3" height="4" loading="${lazy ? "lazy" : "eager"}"></picture>`;
  const cart = `<script type="module" src="/_astro/cart.Ab12_x.js"></script>`;
  const ld = `<script type="application/ld+json">{}</script>`;
  const strip = ({ r = [1, 2, 3], l = [1, 2, 3], s = [false, true, true], scripts = ld + cart, first = true, names = [] } = {}) =>
    `${scripts}<div class="gallery gallery--switch">${r.map((n, i) => radio(n, { checked: first && i === 0, name: names[i] === undefined ? "photo-x" : names[i] })).join("")}` +
    `<div class="gallery__main">${s.map(slide).join("")}</div>` +
    `<div class="gallery__thumbs" role="group">${l.map(label).join("")}</div></div>`;
  const cases = [
    ["the shipped shape: three photographs, ld+json and the cart", strip(), null],
    ["a page with no strip is not this check's business", `<div class="gallery">${slide(false)}</div><script>x()</script>`, null],
    ["a radio missing", strip({ r: [1, 2] }), "2 radios, 3 labels, 3 main images"],
    ["a main image missing", strip({ s: [false, true] }), "3 radios, 3 labels, 2 main images"],
    ["a label pointing nowhere", strip({ l: [1, 2, 4] }), `for="photo-x-4" points at no radio`],
    ["a strip of one", strip({ r: [1], l: [1], s: [false] }), "a strip with 1 radio(s)"],
    ["no radio checked", strip({ first: false }), "the first radio is not checked"],
    ["a radio with no name", strip({ names: ["photo-x", null, "photo-x"] }), "a radio has no name"],
    ["radios across two names", strip({ names: ["photo-x", "photo-x", "photo-y"] }), "radios split across 2 names"],
    ["the first main image lazy", strip({ s: [true, true, true] }), "the first main image is lazy"],
    ["a hidden colour gallery's lazy first image is deferred on purpose",
      `<div data-colour-gallery="White"><div class="gallery"><picture><img src="/img/m.webp" alt="m" width="3" height="4" loading="eager"></picture></div></div><div data-colour-gallery="Black" hidden>${strip({ s: [true, true, true] })}</div>`, null],
    ["a lazy first image in the VISIBLE colour gallery still fails",
      `<div data-colour-gallery="White">${strip({ s: [true, true, true] })}</div><div data-colour-gallery="Black" hidden>${strip()}</div>`, "the first main image is lazy"],
    ["a lazy first image in a shared gallery AFTER a closed hidden wrapper still fails",
      `<div data-colour-gallery="Black" hidden><div class="gallery"><picture><img src="/img/m.webp" alt="m" width="3" height="4" loading="lazy"></picture></div></div><div class="shared">${strip({ s: [true, true, true] })}</div>`, "the first main image is lazy"],
    ["a gallery script beside the cart", strip({ scripts: cart + `<script type="module" src="/_astro/gallery.Zz9.js"></script>` }), "not the cart  /_astro/gallery.Zz9.js"],
    ["an inline script", strip({ scripts: cart + `<script>go()</script>` }), "not the cart  (inline)"],
  ];
  let ok = 0;
  for (const [label, html, mustSay] of cases) {
    const found = stripViolations([{ name: "fixture", html }]);
    if (mustSay === null ? found.length === 0 : found.some((m) => m.includes(mustSay))) ok++;
    else fail("V17", `self-test: ${label} should ${mustSay === null ? "pass" : `fail with "${mustSay}"`}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V17 strip self-test   ${ok}/${cases.length} fixtures behave (3 pass, ${cases.length - 3} fail by name)`);

  if (existsSync(DIST)) {
    const pages = walkAll(join(DIST, "products"))
      .filter((f) => f.endsWith(".html"))
      .map((f) => ({ name: rel(f), html: readFileSync(f, "utf8") }));
    const withStrip = pages.filter((p) => STRIP.test(p.html)).length;
    const found = stripViolations(pages);
    for (const v of found) fail("V17", v);
    console.log(
      `  V17 thumbnail strips  ${withStrip} of ${pages.length} product page(s) carry one` +
        (withStrip === 0 ? " — no product has two photographs yet" : found.length === 0 ? ", every one matches and loads only the cart" : `, ${found.length} violation(s)`)
    );
  }
}

/* ---------- V18 — every region states when an order arrives, and checkout says so ----------
 *
 * Exists because a fee table that lists a county with no arrival time sends a
 * suspicious buyer to the M-Pesa prompt without a timing, which is the gap
 * Prompt 11 closed, and nothing else in this file would notice it reopening.
 *
 * lib/site.ts already throws on a region in site.json with no timing. This is
 * the same rule read from the outside, on what was emitted:
 *
 *   every region in site.json has at least one box on /delivery — an <li>
 *     carrying data-region="<region>"
 *   every element classed fees__region carries a data-region
 *   every box of that region carries a non-empty data-timing
 *   every timing passes timingProblem() — the build-time rule, imported, not copied
 *   /checkout carries a non-empty data-timing-summary paragraph
 *   that paragraph names every region, so none is left to "other counties"
 *
 * The wording self-test runs timingProblem() itself over fixtures, including
 * the "10-30 minutes" case an unanchored range check once rejected.
 *
 * READ BY ATTRIBUTE, NOT BY SHAPE. Until the boxed-items step this parsed one
 * <details> per region and took the name from the text of its <summary>. Then
 * the first region's zones became their own always-open boxes, with no
 * <details> and no summary, and a shape parser would have reported Nairobi
 * missing from a page that shows it twice. The region is now named by the
 * data-region attribute on the box, so the page can change its markup without
 * this check having to learn it again; what is asserted has not moved. A
 * region split across several boxes is held to the rule in every one of them,
 * so one timed box cannot stand in for an untimed sibling.
 */

/** Every way the built timing pages depart from the rules above.
 *  regions: region names from site.json. delivery, checkout: html, or null when not built. */
function timingViolations(regions, delivery, checkout) {
  const out = [];
  if (delivery === null) out.push("/delivery was not built");
  else {
    /* A region box that names no region is invisible to the map below, so an
       untimed box beside a timed sibling would pass. Any element of any tag
       carrying the fees__region class must say which region it is. */
    for (const tag of delivery.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
      const cls = tag[2].match(/\sclass\s*=\s*["']([^"']*)["']/i);
      if (!cls || !cls[1].split(/\s+/).includes("fees__region")) continue;
      if (!/\sdata-region\s*=\s*"[^"]+"/i.test(tag[2])) {
        out.push(`a fees__region box with no data-region: <${tag[1]}${tag[2]}>`);
      }
    }
    /* region -> the timing in each of its boxes, null where a box has none. */
    const found = new Map();
    for (const block of delivery.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)) {
      const region = block[1].match(/\sdata-region\s*=\s*"([^"]*)"/i);
      if (!region) continue;
      const timing = block[2].match(/<span\b[^>]*\sdata-timing\b[^>]*>([^<]*)<\/span>/i);
      const name = region[1].replace(/&amp;/g, "&").trim();
      found.set(name, [...(found.get(name) ?? []), timing ? timing[1].trim() : null]);
    }
    for (const region of regions) {
      if (!found.has(region)) {
        out.push(`region "${region}" is not on /delivery`);
        continue;
      }
      for (const timing of found.get(region)) {
        if (timing === null || timing === "") {
          out.push(`region "${region}" on /delivery has no timing`);
          continue;
        }
        const problem = timingProblem(timing);
        if (problem !== null) out.push(`region "${region}" timing "${timing}": ${problem}`);
      }
    }
  }
  if (checkout === null) out.push("/checkout was not built");
  else {
    const p = checkout.match(/<p\b[^>]*\sdata-timing-summary\b[^>]*>([\s\S]*?)<\/p>/i);
    const text = p ? p[1].replace(/<[^>]*>/g, "").trim() : "";
    if (text === "") out.push("/checkout carries no timing paragraph");
    else {
      for (const region of regions) {
        if (!text.includes(region)) out.push(`/checkout timing paragraph does not name region "${region}"`);
      }
    }
  }
  return out;
}

{
  /* Wording self-test: the function lib/site.ts throws with at build time. */
  const words = [
    ["10-30 minutes", null],
    ["2-5 days", null],
    ["5 minutes", null],
    ["2-5", "a range needs its unit"],
    ["1-2", "a range needs its unit"],
    ["10-30", "a range needs its unit"],
    ["fast delivery", "states no figure"],
    ["1 to 2 working days!", "exclamation mark"],
  ];
  let wordsOk = 0;
  for (const [text, mustSay] of words) {
    const problem = timingProblem(text);
    if (mustSay === null ? problem === null : problem !== null && problem.includes(mustSay)) wordsOk++;
    else fail("V18", `wording self-test: "${text}" should ${mustSay === null ? "pass" : `fail with "${mustSay}"`}, got: ${problem ?? "no problem"}`);
  }
  const wordsPass = words.filter(([, m]) => m === null).length;
  console.log(`  V18 wording self-test  ${wordsOk}/${words.length} fixtures behave (${wordsPass} pass, ${words.length - wordsPass} fail by name)`);

  /* Page self-test. */
  const region = (name, timing) =>
    `<li class="fees__region box" data-region="${name}" data-astro-cid-x><details data-astro-cid-x>` +
    `<summary class="fees__summary" data-astro-cid-x><span class="fees__name">${name}</span><span class="fees__facts">` +
    (timing === undefined ? "" : `<span class="docket__label">Arrives</span><span class="fees__value" data-timing data-astro-cid-x>${timing}</span>`) +
    `</span></summary><table class="zones"></table></details></li>`;
  /* A zone shown as its own open box: no <details>, no summary. */
  const zone = (name, label, timing) =>
    `<li class="fees__region fees__region--open box" data-region="${name}" data-astro-cid-x><p class="fees__name">${label}</p>` +
    `<p class="fees__facts">` +
    (timing === undefined ? "" : `<span class="fees__value" data-timing data-astro-cid-x>${timing}</span>`) +
    `</p></li>`;
  const coast = region("Coast", "Delivered 1 to 2 working days after dispatch.");
  const good = region("Nairobi", "Delivered the same working day it is dispatched.") + region("Coast", "Delivered 1 to 2 working days after dispatch.");
  const summary = (text) => `<p class="checkout__timing" data-timing-summary data-astro-cid-y>${text}</p>`;
  const goodCheckout = summary("Nairobi: delivered the same working day. Coast: delivered 1 to 2 working days after dispatch.");
  const both = ["Nairobi", "Coast"];
  const cases = [
    ["the shipped shape", both, good, goodCheckout, null],
    ["a region with no timing", both, region("Nairobi", "Delivered today.") + region("Coast"), goodCheckout, `"Coast" on /delivery has no timing`],
    ["a region with an empty timing", both, region("Nairobi", "Delivered today.") + region("Coast", " "), goodCheckout, `"Coast" on /delivery has no timing`],
    ["a region missing from /delivery", both, region("Nairobi", "Delivered today."), goodCheckout, `"Coast" is not on /delivery`],
    ["a bare range on the page", both, region("Nairobi", "Delivered today.") + region("Coast", "Delivered 1-2."), goodCheckout, "a range needs its unit"],
    ["checkout with no timing paragraph", both, good, `<p class="checkout__timing">Nairobi and Coast.</p>`, "/checkout carries no timing paragraph"],
    ["checkout leaving a region to \"other counties\"", both, good, summary("Nairobi: same day. Other counties: 1 to 2 working days."), `does not name region "Coast"`],
    ["/delivery not built", both, null, goodCheckout, "/delivery was not built"],
    ["a region as two open zone boxes", both, zone("Nairobi", "Nairobi CBD", "The same working day") + zone("Nairobi", "Nairobi (outside the CBD)", "The same working day") + coast, goodCheckout, null],
    ["one open zone box with no timing", both, zone("Nairobi", "Nairobi CBD", "The same working day") + zone("Nairobi", "Nairobi (outside the CBD)") + coast, goodCheckout, `"Nairobi" on /delivery has no timing`],
    ["an untagged box beside a timed sibling", both, zone("Nairobi", "Nairobi CBD", "The same working day") + `<li class="fees__region fees__region--open box"><p class="fees__name">Nairobi (outside the CBD)</p></li>` + coast, goodCheckout, "a fees__region box with no data-region"],
    ["a <li> with no data-region", both, `<li class="fees__region box">Nairobi<span data-timing>Today.</span></li>` + coast, goodCheckout, `"Nairobi" is not on /delivery`],
  ];
  let ok = 0;
  for (const [label, r, d, c, mustSay] of cases) {
    const found = timingViolations(r, d, c);
    if (mustSay === null ? found.length === 0 : found.some((m) => m.includes(mustSay))) ok++;
    else fail("V18", `self-test: ${label} should ${mustSay === null ? "pass" : `fail with ${mustSay}`}, got: ${found.join("; ") || "no violation"}`);
  }
  const casesPass = cases.filter((c) => c[4] === null).length;
  console.log(`  V18 timing self-test   ${ok}/${cases.length} fixtures behave (${casesPass} pass, ${cases.length - casesPass} fail by name)`);

  const siteData = JSON.parse(readFileSync(join(SRC, "data", "site.json"), "utf8"));
  if (siteData.delivery.timings === undefined) {
    console.log("  V18 timings           none declared in site.json — nothing on /delivery or /checkout to check");
  } else if (existsSync(DIST)) {
    const regions = [...new Set(siteData.delivery.zones.map((z) => z.region))];
    const read = (path) => (existsSync(join(DIST, path)) ? readFileSync(join(DIST, path), "utf8") : null);
    const found = timingViolations(regions, read("delivery/index.html"), read("checkout/index.html"));
    for (const v of found) fail("V18", v);
    console.log(
      `  V18 timings           ${regions.length} region(s), ` +
        (found.length === 0 ? "every one timed on /delivery and named on /checkout" : `${found.length} violation(s)`)
    );
  }
}

/* ---------- V19 — fill() hides the parent of what it fills ----------
 *
 * cart.ts fill() writes into every [data-fill] element on /order-received and sets
 * `parentElement.hidden` from whether the server sent that key. So the parent must
 * be the row that carries `hidden`, with the slot as a direct child. A slot buried
 * in a label span hid the label and left the row's own `hidden` in place, and the
 * promo code never showed. The one visible-by-design row is the Total, which says
 * "Shown on the M-Pesa prompt" until the poll answers and is named below. */

const RECEIVED = join(DIST, "order-received", "index.html");
if (existsSync(RECEIVED)) {
  const html = readFileSync(RECEIVED, "utf8");
  const ROW = /<(\w+)\b([^>]*)>((?:\s*<span\b[^>]*>[^<]*<\/span>)+)\s*<\/\1>/g;
  let placed = 0;
  for (const [, , attrs, kids] of html.matchAll(ROW)) {
    for (const [, key] of kids.matchAll(/\sdata-fill="(\w+)"/g)) {
      placed++;
      if (!/\shidden[\s>]/.test(`${attrs}>`) && !/received__total"/.test(attrs)) fail("V19", `data-fill="${key}" sits in a row that is not hidden`);
    }
  }
  const all = (html.match(/\sdata-fill=/g) || []).length;
  if (placed !== all) fail("V19", `${all - placed} data-fill slot(s) on /order-received are not direct children of their row`);
  console.log(`  V19 fill slots        ${all} on /order-received, each a direct child of the row fill() hides`);
}

/* ---------- V20 — a retired product is shown to its past orders and sold to nobody ----------
 *
 * Paid orders keep the slug they were placed under, and /track and
 * /order-received build their hidden order lines from the catalogue. A product
 * removed from products.json would leave those pages with no row to fill, and
 * the buyer a recorded total with nothing under "What was ordered" - the page
 * behaviour no server test can see. src/data/retired.json keeps a display row
 * for each such slug. This asserts both halves in the built output: the row is
 * there on the two pages that show a past order, and the slug is on no other
 * page, so it cannot be added to a cart, listed, linked or sitemapped. */

{
  const RETIRED = JSON.parse(readFileSync(join(SRC, "data", "retired.json"), "utf8"));
  const pages = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(html|xml)$/.test(e.name)) pages.push(full);
    }
  };
  walk(DIST);
  const SHOWS = new Set([join(DIST, "track", "index.html"), join(DIST, "order-received", "index.html")]);

  for (const { slug } of RETIRED) {
    const row = new RegExp(String.raw`<li\b[^>]*\sdata-retired\b[^>]*\sdata-slug="${slug}"[^>]*\shidden`);
    for (const page of SHOWS) {
      if (!existsSync(page)) fail("V20", `${page} was not built`);
      else if (!row.test(readFileSync(page, "utf8"))) fail("V20", `"${slug}" has no hidden retired row on ${page.replace(DIST, "dist")}`);
    }
    for (const page of pages) {
      if (SHOWS.has(page)) continue;
      const html = readFileSync(page, "utf8");
      if (html.includes(`data-slug="${slug}"`) || html.includes(`/products/${slug}/`) || html.includes(`>${slug}<`)) {
        fail("V20", `retired slug "${slug}" appears on ${page.replace(DIST, "dist")}`);
      }
    }
  }
  console.log(`  V20 retired products  ${RETIRED.length} slug(s), a hidden row on /track and /order-received, on no other page`);
}

/* ---------- V21 — a test product never reaches a listing or the sitemap ----------
 *
 * A product flagged `test: true` is built, because a direct link and an order must
 * still work while it has stock, and it is OFFERED nowhere. The mechanism is one
 * line (isListed in src/lib/products.ts) plus the sitemap filter and the noindex on
 * its page. It is deliberately NOT in robots.txt. This gate is what stops any one of those
 * quietly regressing, and it asks the built output rather than the source: a page
 * that mentions the slug and is not one of the pages allowed to is a leak.
 *
 * ALLOWED to name it: its own page, and the four pages that carry one hidden row
 * per orderable product (/order, /checkout, /order-received, /track) so that a
 * line can be shown. Everything else, including the sitemap, the homepage, every
 * category, audience and campaign page and every other product page (the related
 * row), must not contain the slug at all.
 *
 * It has a self-test, as the other gates do: fixtures that must pass and fixtures
 * that must fail BY NAME, so a gate that has stopped looking says so. */

/** files: Map of dist-relative path to text. Returns the violations. */
function testLeaks(files, slugs) {
  const out = [];
  for (const slug of slugs) {
    const own = `dist/products/${slug}/index.html`;
    const allowed = new Set([own, "dist/order/index.html", "dist/checkout/index.html", "dist/order-received/index.html", "dist/track/index.html"]);
    for (const [path, text] of files) {
      if (!allowed.has(path) && text.includes(slug)) out.push(`${path} names the test product "${slug}"`);
    }
  }
  return out;
}

{
  const cases = [
    ["a clean tree", new Map([["dist/index.html", "<a href=/t-shirts>"], ["dist/sitemap.xml", "<loc>/products/crew-tee</loc>"], ["dist/order/index.html", 'data-slug="test-x"'], ["dist/products/test-x/index.html", "test-x"]]), null],
    ["the sitemap", new Map([["dist/sitemap.xml", "<loc>/products/test-x</loc>"]]), "dist/sitemap.xml"],
    ["a category page", new Map([["dist/t-shirts/index.html", '<a href="/products/test-x">']]), "dist/t-shirts/index.html"],
    ["the homepage", new Map([["dist/index.html", "test-x"]]), "dist/index.html"],
    ["another product page (the related row)", new Map([["dist/products/crew-tee/index.html", "/products/test-x"]]), "dist/products/crew-tee/index.html"],
  ];
  let ok = 0;
  for (const [label, files, mustName] of cases) {
    const found = testLeaks(files, ["test-x"]);
    if (mustName === null) {
      if (found.length === 0) ok++;
      else fail("V21", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustName))) ok++;
    else fail("V21", `self-test: ${label} should fail naming ${mustName}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V21 test self-test    ${ok}/${cases.length} fixtures behave (1 passes, ${cases.length - 1} fail by name)`);
}

if (existsSync(DIST)) {
  const files = new Map(
    walkAll(DIST)
      .filter((f) => /\.(html|xml|txt)$/.test(f) && !f.endsWith("robots.txt"))
      .map((f) => [rel(f), readFileSync(f, "utf8")])
  );
  const found = testLeaks(files, TEST_SLUGS);
  for (const message of found) fail("V21", message);

  /* The page that is allowed to name it must say noindex. It must NOT be in
     robots.txt: a Disallow publishes the slug in a public file and stops a crawler
     reading the noindex, so the two together defeat each other. */
  const robotsPath = join(DIST, "robots.txt");
  const robots = existsSync(robotsPath) ? readFileSync(robotsPath, "utf8") : "";
  for (const slug of TEST_SLUGS) {
    const page = files.get(`dist/products/${slug}/index.html`) ?? "";
    if (!/<meta\s[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(page)) fail("V21", `/products/${slug} does not say noindex`);
    if (robots.includes(slug)) fail("V21", `robots.txt names the test product "${slug}" — that publishes it, and hides the noindex from crawlers`);
  }
  console.log(`  V21 test products     ${TEST_SLUGS.length} flagged, none in the sitemap or any listing, each noindex, and none named in robots.txt${found.length ? `, ${found.length} LEAK(S)` : ""}`);
}

/* ---------- V22 — the deposit plan is on exactly when pickup.till AND depositPolicy are set ----------
 *
 * The owner has not supplied the shop's till number, so the deposit plan ships
 * built and OFF. TWO values switch it on: site.json `pickup.till`, and
 * `delivery.afterPayment.depositPolicy`, what happens to a deposit that is never
 * collected. src/lib/site.ts refuses to build with a till and no policy; this
 * repeats that on the data file so the rule survives a rewrite of either. This is
 * the check that the switch is nothing else: with a till the built /checkout offers the plan and
 * prints that till, and without one it carries no trace of the plan, so the page can
 * never invite a buyer to pay half to a number that does not exist, and a till typed
 * into site.json cannot be forgotten by the template.
 *
 * It reads the built page and the data file and nothing else, so it stays true
 * whichever way the templates are rewritten. The self-test below proves it can fail
 * in both directions, because a gate that has only ever passed has not been shown to
 * be able to fail.
 */

/* Astro prints text HTML-escaped, so a policy with an apostrophe or an ampersand
   * is on the built page as &#39; or &amp;, never as typed. Both policy checks
   * compare against the escaped form. */
const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;").replace(/"/g, "&quot;");

function depositProblems(html, till, address, policy = null) {
  const out = [];
  const printed = policy === null ? null : escapeHtml(policy);
  if (till !== null && policy === null) out.push("a till is set and depositPolicy is null: the plan needs both");
  const offers = /value="?pickup-deposit"?/.test(html);
  if (!html.includes(address)) out.push("the pickup address from site.json is not on the page");
  if (till === null) {
    if (offers) out.push("the deposit option is offered with no till");
    /* An input tag, not the word: the stylesheet names the attribute in a selector. */
    if (/<input[^>]*data-half/.test(html)) out.push("the page carries a deposit preview with no till");
    if (printed !== null && html.includes(printed)) out.push("the page prints a deposit policy with no deposit plan");
  } else {
    if (!offers) out.push("a till is set and the deposit option is not offered");
    if (!html.includes(till)) out.push(`a till is set and "${till}" is not printed`);
    if (printed !== null && !html.includes(printed)) out.push("a policy is set and is not printed beside the deposit option");
  }
  return out;
}

{
  const address = "Agro House, First floor, Room 20. Opposite Afya Centre.";
  const cases = [
    ["no till, no plan", `${address}`, null, null],
    ["a till and the plan", `${address} <input value="pickup-deposit" data-half="1"> 123456 THE POLICY`, "123456", null, "THE POLICY"],
    ["a till with no depositPolicy", `${address} <input value="pickup-deposit" data-half="1"> 123456`, "123456", "needs both"],
    ["a policy with an apostrophe, printed escaped", `${address} <input value="pickup-deposit" data-half="1"> 123456 It&#39;s kept for 7 days`, "123456", null, "It's kept for 7 days"],
    ["a policy with an ampersand, printed escaped", `${address} <input value="pickup-deposit" data-half="1"> 123456 Fees &amp; losses`, "123456", null, "Fees & losses"],
    ["an apostrophe policy that is absent", `${address} <input value="pickup-deposit" data-half="1"> 123456`, "123456", "is not printed beside", "It's kept for 7 days"],
    ["an ampersand policy that is absent", `${address} <input value="pickup-deposit" data-half="1"> 123456`, "123456", "is not printed beside", "Fees & losses"],
    ["an escaped policy printed with no plan", `${address} It&#39;s kept for 7 days`, null, "policy with no deposit plan", "It's kept for 7 days"],
    ["a policy with no plan, printed", `${address} THE POLICY`, null, "policy with no deposit plan", "THE POLICY"],
    ["no till but the plan is offered", `${address} <input value="pickup-deposit">`, null, "the deposit option is offered with no till"],
    ["no till but a preview remains", `${address} <input data-half="1">`, null, "deposit preview with no till"],
    ["a till but no plan", `${address}`, "123456", "deposit option is not offered"],
    ["a till that is not printed", `${address} <input value="pickup-deposit">`, "123456", "is not printed"],
    ["the address went missing", "nothing", null, "pickup address"],
  ];
  let ok = 0;
  for (const [label, html, till, mustSay, policy = null] of cases) {
    const found = depositProblems(html, till, address, policy);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V22", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustSay))) ok++;
    else fail("V22", `self-test: ${label} should fail saying "${mustSay}", got: ${found.join("; ") || "no problem"}`);
  }
  console.log(`  V22 deposit self-test ${ok}/${cases.length} fixtures behave (${cases.filter((c) => c[3] === null).length} pass, ${cases.filter((c) => c[3] !== null).length} fail by name)`);
}

if (existsSync(DIST)) {
  const siteData = JSON.parse(readFileSync(join(SRC, "data", "site.json"), "utf8"));
  const pickup = siteData.pickup ?? {};
  const till = typeof pickup.till === "string" ? pickup.till : null;
  const policy = typeof siteData.delivery?.afterPayment?.depositPolicy === "string" ? siteData.delivery.afterPayment.depositPolicy.trim() : null;
  const page = join(DIST, "checkout", "index.html");
  if (!existsSync(page)) fail("V22", "dist/checkout/index.html was not built");
  else {
    const found = depositProblems(readFileSync(page, "utf8"), till, pickup.address ?? "", policy);
    for (const message of found) fail("V22", `/checkout: ${message}`);
    console.log(`  V22 deposit plan      ${till === null ? "OFF (pickup.till is null)" : `ON (till ${till})`}${policy === null ? ", no policy" : ", policy stated"}, /checkout agrees${found.length ? `, ${found.length} PROBLEM(S)` : ""}`);
  }
}

/* ---------- V23 — without :has(), /order-received and /track read neutral ----------
 *
 * Which wording of "paid" a pickup, a deposit or a delivery gets is chosen by CSS
 * :has(). A browser that cannot evaluate it must not fall back to the delivery
 * wording: a pickup order told "dispatched from Nairobi" is a false statement on
 * the screen a buyer keeps. So the default markup is neutral, and every element
 * that claims a dispatch, an arrival or a collection carries data-needs-has, is
 * display:none outside the @supports selector(:has(*)) block, and is turned on
 * only inside it.
 *
 * This reads the BUILT page back the way such a browser would: it strips the
 * @supports block from the stylesheet, requires the default-off rule to survive,
 * removes every data-needs-has element from the result section, and asserts that
 * what is left says nothing about dispatching, arriving or collecting, and that
 * the neutral wording is there to be shown. Zero JavaScript is involved.
 */

function stripSupports(css) {
  let out = css;
  for (;;) {
    const at = out.indexOf("@supports");
    if (at === -1) return out;
    const open = out.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < out.length; end++) {
      if (out[end] === "{") depth++;
      else if (out[end] === "}" && --depth === 0) break;
    }
    out = out.slice(0, at) + out.slice(end + 1);
  }
}

/* Removes each element whose opening tag carries `attr`, with its children. */
function dropElements(html, attr) {
  const open = new RegExp(`<(\\w+)\\b[^>]*\\s${attr}[\\s>=][^>]*>`);
  let out = html;
  for (let m = open.exec(out); m; m = open.exec(out)) {
    const tag = m[1];
    const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = out.length;
    for (let t = re.exec(out); t; t = re.exec(out)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = t.index + t[0].length;
        break;
      }
    }
    out = out.slice(0, m.index) + out.slice(end);
  }
  return out;
}

function neutralProblems(html, sectionClass) {
  const out = [];
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
  if (!/\[data-needs-has\][^{]*\{[^}]*display:\s*none/.test(stripSupports(css))) {
    out.push("no rule turns [data-needs-has] off outside the @supports block");
  }
  if (!/@supports\s+selector\(:has\(\*\)\)/.test(css)) out.push("the variants are not gated by @supports selector(:has(*))");
  const start = html.indexOf(`<section class="${sectionClass}"`);
  const end = html.indexOf("</section>", start);
  if (start === -1 || end === -1) return [...out, `no <section class="${sectionClass}">`];
  const section = html.slice(start, end).replace(/<!--[\s\S]*?-->/g, "");
  if (!/v-neutral/.test(section)) out.push("there is no neutral wording to fall back to");
  const left = dropElements(section, "data-needs-has").replace(/<[^>]+>/g, " ");
  const claim = left.match(/dispatch\w*|arriv\w*|collect\w*|ready for/i);
  if (claim) out.push(`outside data-needs-has the page says "${claim[0]}"`);
  return out;
}

{
  const css = () => `<style>[data-needs-has]{display:none}@supports selector(:has(*)){[data-needs-has]{display:block}}</style>`;
  const page = (body, style = css()) => `${style}<section class="received">${body}</section>`;
  const cases = [
    ["a neutral page", page(`<p class="x-v-neutral">Payment received.</p><p data-needs-has>Dispatched from Nairobi.</p>`), null],
    ["a variant that is not gated", page(`<p class="x-v-neutral">ok</p><p>Dispatched from Nairobi.</p>`), "dispatched"],
    ["a collection claim that is not gated", page(`<p class="x-v-neutral">ok</p><div data-needs-has><p>x</p></div><p>Collect from here.</p>`), "collect"],
    ["no default-off rule", page(`<p class="x-v-neutral">ok</p>`, "<style>@supports selector(:has(*)){[data-needs-has]{display:none}}</style>"), "outside the @supports block"],
    ["no neutral wording", page(`<p data-needs-has>Dispatched.</p>`), "no neutral wording"],
    ["a nested variant is removed whole", page(`<p class="x-v-neutral">ok</p><div data-needs-has><div><p>arriving by Monday</p></div></div>`), null],
  ];
  let ok = 0;
  for (const [label, html, mustSay] of cases) {
    const found = neutralProblems(html, "received");
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V23", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.toLowerCase().includes(mustSay))) ok++;
    else fail("V23", `self-test: ${label} should fail saying "${mustSay}", got: ${found.join("; ") || "no problem"}`);
  }
  console.log(`  V23 neutral self-test ${ok}/${cases.length} fixtures behave (2 pass, ${cases.length - 2} fail by name)`);
}

if (existsSync(DIST)) {
  for (const [route, sectionClass] of [["order-received", "received"], ["track", "track"]]) {
    const page = join(DIST, route, "index.html");
    if (!existsSync(page)) {
      fail("V23", `dist/${route}/index.html was not built`);
      continue;
    }
    const found = neutralProblems(readFileSync(page, "utf8"), sectionClass);
    for (const message of found) fail("V23", `/${route}: ${message}`);
    console.log(`  V23 no-:has() default /${route.padEnd(14)} neutral${found.length ? `, ${found.length} PROBLEM(S)` : ", nothing claims a dispatch or a collection"}`);
  }
}

/* ---------- V24 — no unlisted product is in the sitemap ----------
 *
 * A sitemap offers a URL to a search engine, which makes it a listing like any
 * grid. A product with no photograph, or flagged test, is listed nowhere; its
 * page is still built, so a direct link and an order work. The match is the whole
 * /products/<slug> address, so one slug that begins another is not a hit. */

/** Returns the violations in a sitemap's text. */
function unlistedInSitemap(xml, slugs) {
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/\/$/, ""));
  return slugs
    .filter((slug) => paths.some((loc) => loc.endsWith(`/products/${slug}`)))
    .map((slug) => `the sitemap names the unlisted product "${slug}"`);
}

{
  const loc = (path) => `<url><loc>https://shop.example${path}</loc></url>`;
  const cases = [
    ["only listed products", loc("/") + loc("/products/crew-tee"), ["tee"], null],
    ["an unlisted product", loc("/products/crush-hat"), ["crush-hat"], '"crush-hat"'],
    ["an unlisted product with a trailing slash", loc("/products/crush-hat/"), ["crush-hat"], '"crush-hat"'],
    ["one unlisted among listed", loc("/products/a") + loc("/products/pendant") + loc("/products/b"), ["pendant"], '"pendant"'],
  ];
  let ok = 0;
  for (const [label, xml, slugs, mustSay] of cases) {
    const found = unlistedInSitemap(xml, slugs);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V24", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustSay))) ok++;
    else fail("V24", `self-test: ${label} should fail naming ${mustSay}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V24 sitemap self-test ${ok}/${cases.length} fixtures behave (1 passes, ${cases.length - 1} fail by name)`);
}

if (existsSync(join(DIST, "sitemap.xml"))) {
  const xml = readFileSync(join(DIST, "sitemap.xml"), "utf8");
  const found = unlistedInSitemap(xml, UNLISTED_SLUGS);
  for (const message of found) fail("V24", message);
  console.log(
    !xml.includes("<loc>")
      ? "  V24 unlisted          the sitemap is empty (no site url), so nothing was checked"
      : `  V24 unlisted          ${UNLISTED_SLUGS.length} unlisted product(s), ${found.length ? `${found.length} IN THE SITEMAP` : "none in the sitemap"}`
  );
}

/* ---------- V25 — no product name carries a banned word ----------
 *
 * The words are CLAUDE.md's "Banned words" list. V6 is about constructs, and
 * nothing read product names before this. Whole words only: MOMENTAURA contains
 * "aura" and is not a use of it.
 *
 * The exemption is a PHRASE the owner chose, never the word inside it, so a new
 * name carrying "signature" or "aura" still fails. The list below is the one in
 * CLAUDE.md's exemption line, and the two change together. Retired names are read
 * too: /track and /order-received still print them. */

const BANNED_WORDS = [
  "elevate", "unlock", "seamless", "supercharge", "effortless", "transform", "curated", "timeless",
  "luxury", "premium", "bespoke", "signature", "aura", "moments", "journey", "experience", "discover",
  "founded on a passion for", "born from a love of",
];
const EXEMPT_NAMES = ["Signature Jogger", "The Femme Aura", "Auraflex"];

function bannedInNames(items) {
  const out = [];
  for (const { slug, name } of items) {
    const rest = EXEMPT_NAMES.reduce((text, phrase) => text.replace(new RegExp(`\\b${phrase}\\b`, "gi"), " "), name);
    for (const word of BANNED_WORDS) {
      if (new RegExp(`\\b${word}\\b`, "i").test(rest)) out.push(`"${slug}" is named "${name}", which uses the banned word "${word}"`);
    }
  }
  return out;
}

{
  const cases = [
    ["a plain name", "The Wordmark: Chest Logo Hoodie", null],
    ["the shop's own name", "T-shirt, MOMENTAURA chest logo", null],
    ["an exempt phrase", "The Femme Aura: Graphic Tee", null],
    ["the old hoodie name", "The Signature: Wordmark Hoodie", '"signature"'],
    ["the word outside its exempt phrase", "Signature Hoodie", '"signature"'],
    ["another aura", "Aura Hoodie", '"aura"'],
    ["a second word beside an exempt phrase", "The Femme Aura: Premium Tee", '"premium"'],
    ["capitals", "LUXURY TEE", '"luxury"'],
  ];
  let ok = 0;
  for (const [label, name, mustSay] of cases) {
    const found = bannedInNames([{ slug: "fixture", name }]);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V25", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustSay) && m.includes(name))) ok++;
    else fail("V25", `self-test: ${label} should fail naming ${mustSay}, got: ${found.join("; ") || "no violation"}`);
  }
  console.log(`  V25 names self-test   ${ok}/${cases.length} fixtures behave (${cases.filter((c) => c[2] === null).length} pass, ${cases.filter((c) => c[2] !== null).length} fail by name)`);
}

{
  const retired = JSON.parse(readFileSync(join(SRC, "data", "retired.json"), "utf8"));
  const names = [...PRODUCT_DATA, ...retired];
  const found = bannedInNames(names);
  for (const message of found) fail("V25", message);
  console.log(`  V25 product names     ${names.length} name(s), ${found.length ? `${found.length} BANNED WORD(S)` : "no banned word"}`);
}

/* ---------- V26 — the campaign switches off the day after endsOn ----------
 *
 * When the campaign's end date passes, the banner, the homepage hero link, the
 * footer link and the product grid on /holiday-offer must switch off by
 * themselves. The page does not 404 — an old link landing on an honest sentence
 * explaining the campaign ended beats an error — but it must not offer products,
 * state promo codes or emit keyframes.
 *
 * This asserts that:
 *   1. campaignLive(dayAfter) evaluates to false for any campaign window;
 *   2. on the day after endsOn, a banner carrying the ended state renders nothing;
 *   3. the ended page carries the ended prose notice and no product grid;
 *   4. the homepage hero CTA and docket row switch off when stripLive is false;
 *   5. the footer link switches off when live is false;
 *   6. self-test fixtures prove the check fails by name if any of these persist past endsOn.
 */

const dayAfter = (iso) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

function campaignExpiryProblems({ strip, offer, index, base, liveLogic }) {
  const out = [];
  if (liveLogic !== null) {
    const isLive = (startsOn, endsOn, today) => startsOn !== null && endsOn !== null && startsOn <= today && today <= endsOn;
    if (isLive("2026-12-01", "2026-12-25", dayAfter("2026-12-25"))) {
      out.push("campaignLive evaluates to true on the day after endsOn");
    }
  }
  if (!/\{\s*live\s*&&\s*\(/.test(strip)) {
    out.push("CampaignStrip is not gated by live");
  }
  if (!/page__ended/.test(offer)) {
    out.push("holiday-offer.astro has no ended state");
  }
  if (!/live\s*\?\s*\(/.test(offer) || !/:\s*\(/.test(offer)) {
    out.push("holiday-offer.astro does not branch on live");
  }
  if (!/cta\s*=\s*stripLive\s*\?/.test(index)) {
    out.push("index.astro hero CTA is not gated by stripLive");
  }
  if (!/stripLive\s*&&\s*campaign\.endsOn/.test(index)) {
    out.push("index.astro hero docket is not gated by stripLive");
  }
  if (!/\{\s*live\s*&&\s*<a\s[^>]*href=["']\/holiday-offer["']/.test(base)) {
    out.push("Base.astro footer campaign link is not gated by live");
  }
  return out;
}

{
  const cleanStrip = "{ live && ( <div class='strip'>...</div> ) }";
  const cleanOffer = "const live = campaignLive(); { live ? ( <section class='group'>...</section> ) : ( <p class='page__ended'>ended</p> ) }";
  const cleanIndex = "const cta = stripLive ? { href: '/holiday-offer/' } : { href: '/products/' }; { stripLive && campaign.endsOn && ( <dt>ends</dt> ) }";
  const cleanBase = "{ live && <a href='/holiday-offer'>{campaign.name}</a> }";

  const cases = [
    ["compliant templates and logic", { strip: cleanStrip, offer: cleanOffer, index: cleanIndex, base: cleanBase, liveLogic: true }, null],
    ["strip renders without live check", { strip: "<div class='strip'>...</div>", offer: cleanOffer, index: cleanIndex, base: cleanBase, liveLogic: true }, "CampaignStrip is not gated by live"],
    ["offer page has no ended state", { strip: cleanStrip, offer: "{ live ? ( <p>ok</p> ) : ( <p>oops</p> ) }", index: cleanIndex, base: cleanBase, liveLogic: true }, "holiday-offer.astro has no ended state"],
    ["offer page does not branch on live", { strip: cleanStrip, offer: "<section class='group'>products</section><p class='page__ended'>ended</p>", index: cleanIndex, base: cleanBase, liveLogic: true }, "holiday-offer.astro does not branch on live"],
    ["index CTA not gated by stripLive", { strip: cleanStrip, offer: cleanOffer, index: "const cta = { href: '/holiday-offer/' }; { stripLive && campaign.endsOn && ( <dt>ends</dt> ) }", base: cleanBase, liveLogic: true }, "index.astro hero CTA is not gated by stripLive"],
    ["index docket not gated by stripLive", { strip: cleanStrip, offer: cleanOffer, index: "const cta = stripLive ? { href: '/holiday-offer/' } : { href: '/products/' }; <dt>ends</dt>", base: cleanBase, liveLogic: true }, "index.astro hero docket is not gated by stripLive"],
    ["footer link not gated by live", { strip: cleanStrip, offer: cleanOffer, index: cleanIndex, base: "<a href='/holiday-offer'>Holiday offer</a>", liveLogic: true }, "Base.astro footer campaign link is not gated by live"],
  ];
  let ok = 0;
  for (const [label, fixture, mustSay] of cases) {
    const found = campaignExpiryProblems(fixture);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V26", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustSay))) ok++;
    else fail("V26", `self-test: ${label} should fail saying "${mustSay}", got: ${found.join("; ") || "no problem"}`);
  }
  console.log(`  V26 expiry self-test  ${ok}/${cases.length} fixtures behave (1 passes, ${cases.length - 1} fail by name)`);
}

{
  const stripPath = join(SRC, "components", "CampaignStrip.astro");
  const offerPath = join(SRC, "pages", "holiday-offer.astro");
  const indexPath = join(SRC, "pages", "index.astro");
  const basePath = join(SRC, "layouts", "Base.astro");

  if (existsSync(stripPath) && existsSync(offerPath) && existsSync(indexPath) && existsSync(basePath)) {
    const found = campaignExpiryProblems({
      strip: readFileSync(stripPath, "utf8"),
      offer: readFileSync(offerPath, "utf8"),
      index: readFileSync(indexPath, "utf8"),
      base: readFileSync(basePath, "utf8"),
      liveLogic: true,
    });
    for (const msg of found) fail("V26", msg);
    console.log(`  V26 campaign expiry   the banner, hero, footer and offer page switch off automatically the day after endsOn${found.length ? `, ${found.length} PROBLEM(S)` : ""}`);
  }
}

/* ---------- V27 — each picture has the widths it should, and no others ----------
 *
 * A photograph ships at 400, 800 and 1200. A render too narrow for 1200 may ship
 * at 400 and 800, and records that as "widths" (CLAUDE.md, Imagery). V14 cannot
 * tell the two apart: it only asks that what a page names exists. So this reads
 * the catalogue against the files in public/img/ and fails:
 *
 *   a photograph that records fewer than three widths, or lacks a file for one
 *   any picture lacking an AVIF or WebP for a width it should have
 *   a file at a width the entry does not record, which for a capped render is a
 *     1200 rendition its source could not have produced */

/** products: catalogue records. files: the names in public/img/. */
function widthProblems(items, files) {
  const out = [];
  const have = new Set(files);
  for (const product of items) {
    const sets = [product.photos ?? [], ...(product.colours ?? []).map((c) => c.photos ?? [])];
    for (const photo of sets.flat()) {
      const m = /^\/img\/(.+)-800\.([0-9a-f]{8})\.webp$/.exec(photo.src ?? "");
      if (!m) {
        out.push(`"${product.slug}" has a src scripts/images.mjs would not write: ${photo.src}`);
        continue;
      }
      const [, stem, hash] = m;
      const render = product.photoKind === "render";
      const widths = photo.widths ?? [400, 800, 1200];
      if (!render && widths.join() !== "400,800,1200") {
        out.push(`"${product.slug}" is a photograph with fewer than three widths: ${stem} records ${widths.join(", ")}`);
      }
      for (const width of [400, 800, 1200]) {
        for (const ext of ["avif", "webp"]) {
          const name = `${stem}-${width}.${hash}.${ext}`;
          if (widths.includes(width) && !have.has(name)) out.push(`"${product.slug}" is missing ${name}`);
          if (!widths.includes(width) && have.has(name)) out.push(`"${product.slug}" has ${name}, a width its source could not have produced`);
        }
      }
    }
  }
  return out;
}

{
  const set = (stem, widths) => widths.flatMap((w) => [`${stem}-${w}.aaaaaaaa.avif`, `${stem}-${w}.aaaaaaaa.webp`]);
  const item = (photoKind, widths) => [{ slug: "x", photoKind, photos: [{ src: "/img/x-1-800.aaaaaaaa.webp", ...(widths ? { widths } : {}) }] }];
  const all = set("x-1", [400, 800, 1200]);
  const two = set("x-1", [400, 800]);
  const cases = [
    ["a photograph with three widths", item("photograph"), all, null],
    ["a render with three widths", item("render"), all, null],
    ["a capped render", item("render", [400, 800]), two, null],
    ["a photograph recording two widths", item("photograph", [400, 800]), two, "photograph with fewer than three widths"],
    ["a photograph with two widths of files", item("photograph"), two, "is missing x-1-1200"],
    ["a capped render with a 1200 file", item("render", [400, 800]), all, "x-1-1200.aaaaaaaa.avif, a width its source could not have produced"],
    ["a render with a missing file", item("render", [400, 800]), two.slice(1), "is missing x-1-400.aaaaaaaa.avif"],
    ["a colour's photograph with two widths", [{ slug: "x", photoKind: "photograph", photos: [], colours: [{ photos: item("photograph", [400, 800])[0].photos }] }], two, "photograph with fewer than three widths"],
  ];
  let ok = 0;
  for (const [label, items, files, mustSay] of cases) {
    const found = widthProblems(items, files);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V27", `self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((m) => m.includes(mustSay) && m.includes('"x"'))) ok++;
    else fail("V27", `self-test: ${label} should fail saying "${mustSay}", got: ${found.join("; ") || "no problem"}`);
  }
  console.log(`  V27 widths self-test  ${ok}/${cases.length} fixtures behave (${cases.filter((c) => c[3] === null).length} pass, ${cases.filter((c) => c[3] !== null).length} fail by name)`);
}

{
  const dir = join(ROOT, "public", "img");
  const found = widthProblems(PRODUCT_DATA, existsSync(dir) ? readdirSync(dir) : []);
  for (const message of found) fail("V27", message);
  const pictures = PRODUCT_DATA.flatMap((p) => [...p.photos, ...(p.colours ?? []).flatMap((c) => c.photos ?? [])]);
  console.log(
    `  V27 picture widths    ${pictures.length} picture(s), ${pictures.filter((p) => p.widths).length} capped render(s), ${found.length ? `${found.length} PROBLEM(S)` : "every one has its widths and no others"}`
  );
}

/* The Christmas banner is not in products.json, so the loop above never sees it,
 * and this is where its widths are held. Its recipe is 800 and 1200, by design:
 * the source is 1774 wide, so there is no upscale, and a 400 would be a file no
 * layout asks for (the banner is never smaller than a phone's width). It is exempted
 * from the three-width rule for photographs by being checked here against its own
 * list, not by loosening the check above. The renditions of exactly one hash must
 * be in public/img/, in both formats, and no other banner file may sit beside them. */
function bannerWidthProblems(banner, files) {
  const out = [];
  if (!banner) return out;
  const m = /^\/img\/christmas-banner-800\.([0-9a-f]{8})\.webp$/.exec(banner.src ?? "");
  if (!m) return [`christmasBanner has a src scripts/images.mjs --banner would not write: ${banner.src}`];
  if ((banner.widths ?? []).join() !== "800,1200") out.push(`christmasBanner records widths ${(banner.widths ?? []).join(", ")}, not 800, 1200`);
  const want = new Set([800, 1200].flatMap((w) => ["avif", "webp"].map((ext) => `christmas-banner-${w}.${m[1]}.${ext}`)));
  for (const name of want) if (!files.includes(name)) out.push(`christmasBanner is missing ${name}`);
  for (const name of files) {
    if (/^christmas-banner-\d+\.[0-9a-f]{8}\.(avif|webp)$/.test(name) && !want.has(name)) {
      out.push(`christmasBanner has ${name}, a rendition its recipe does not make`);
    }
  }
  return out;
}

{
  const set = (hash, widths) => widths.flatMap((w) => [`christmas-banner-${w}.${hash}.avif`, `christmas-banner-${w}.${hash}.webp`]);
  const entry = (widths) => ({ src: "/img/christmas-banner-800.aaaaaaaa.webp", widths });
  const cases = [
    ["a banner with 800 and 1200", entry([800, 1200]), set("aaaaaaaa", [800, 1200]), null],
    ["no banner", null, set("aaaaaaaa", [800, 1200]), null],
    ["a banner with a 400 beside it", entry([800, 1200]), set("aaaaaaaa", [400, 800, 1200]), "christmas-banner-400.aaaaaaaa.avif, a rendition its recipe does not make"],
    ["a banner with no 1200", entry([800, 1200]), set("aaaaaaaa", [800]), "is missing christmas-banner-1200.aaaaaaaa.avif"],
    ["a banner recording 400 and 800", entry([400, 800]), set("aaaaaaaa", [800, 1200]), "records widths 400, 800"],
    ["a stale hash left behind", entry([800, 1200]), [...set("aaaaaaaa", [800, 1200]), ...set("bbbbbbbb", [800])], "christmas-banner-800.bbbbbbbb.avif, a rendition its recipe does not make"],
  ];
  let ok = 0;
  for (const [label, banner, files, mustSay] of cases) {
    const found = bannerWidthProblems(banner, files);
    if (mustSay === null) {
      if (found.length === 0) ok++;
      else fail("V27", `banner self-test: ${label} should pass, got: ${found.join("; ")}`);
    } else if (found.some((message) => message.includes(mustSay))) ok++;
    else fail("V27", `banner self-test: ${label} should fail saying "${mustSay}", got: ${found.join("; ") || "no problem"}`);
  }
  console.log(`  V27 banner self-test  ${ok}/${cases.length} fixtures behave (2 pass, 4 fail by name)`);
}

{
  const dir = join(ROOT, "public", "img");
  const banner = JSON.parse(readFileSync(join(ROOT, "src", "data", "site.json"), "utf8")).christmasBanner ?? null;
  const found = bannerWidthProblems(banner, existsSync(dir) ? readdirSync(dir) : []);
  for (const message of found) fail("V27", message);
  console.log(`  V27 banner widths     ${banner ? `800 and 1200 in both formats${found.length ? `, ${found.length} PROBLEM(S)` : ", nothing else"}` : "no banner set"}`);
}

/* ---------- report ---------- */

for (const n of notes) console.log(`\n  note: ${n}`);

if (failures.length) {
  console.error(`\n  ${failures.length} failure${failures.length === 1 ? "" : "s"}:\n`);
  for (const f of failures) console.error(`  ${f}`);
  console.error("");
  process.exit(1);
}

console.log("\n  all checks pass.\n");
