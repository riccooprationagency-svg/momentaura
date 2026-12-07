# Build constraints — MomentAura

Read this file fully before writing any code. Every session.

**This file supersedes everything in `docs/`.** Those documents carry reasoning and
history; this one carries the rules. Where they conflict, this file wins. If a prompt
conflicts with this file, say so rather than silently following it.

---

## Stack

Astro (static output) · Cloudflare Pages · Cloudflare KV for order state · Cloudflare
Functions for anything touching money. No React, no Tailwind, no UI library. Plain CSS
with custom properties. Ask before adding any dependency; the answer is almost always no.

**Runtime: Astro, and nothing else. That half has never moved, and it is the half that
matters** — it is what keeps the shipped output at zero JavaScript beyond the cart. V4
holds the one script to a budget, but V4 only ever gets to count one file because this
list has one name on it.

**Build time: `sharp` only, pinned to an exact version.** Step 12 added it for
`scripts/images.mjs`. It never reaches a browser: it runs at a keyboard to produce AVIF
and WebP at three widths, and the renditions it writes are committed. `npm run build`
never imports it, and a deploy installed with `--omit=dev` emits byte-identical output.
It is pinned rather than ranged because it decides what a photograph looks like, and the
same frame through a different libvips is different bytes.

**One owner exception to "the cart is the only client-side JavaScript", dated 7 December
2026, at Ric's instruction in that session: the Meta pixel.** `fbevents.js` is loaded from
`https://connect.facebook.net` by the one cart script at idle, never by a tag in the HTML, so
V4's "no inline script anywhere" and "one `.js` in `dist/`" still hold. It loads only on
`momentaurastores.co.ke`, never when the browser sends Global Privacy Control, never on a
product with `test: true` or on `/track`, with automatic configuration off. It is sent a
product slug, a price, a currency and a paid order total, and nothing personal. The checkout
checkbox and the server-side Conversions API send that preceded it are removed. The pixel ID
is `site.json` `metaPixelId`. The privacy page says all of this; it no longer says "no tracking
pixels" or "no cookies". This is the only third-party script, and it is not a precedent for a
second: the next one needs the owner's written decision in this file as this one has.

V1 in `verify.mjs` now holds a named list rather than asserting an absence — a budget
rather than a fact — and asserts the pin. **The next name argues its case in that comment,
with what it buys and what it costs, in the commit that adds it.** An allow-list of one is
still a gate; one that grows without an argument each time is a comment.

## What this sells

Apparel and accessories — t-shirts, hoodies, sweatshirts, bags, watches, necklaces.
Nairobi, Kenya. Prices in KSh. Payment by M-Pesa.

Dated 2 December 2026, at the owner's instruction: three test products (`test-item-a`, `test-item-b`, `test-item-c`) exist at KSh 5 with `test: true`, stock 0 and no photographs yet, and each is opened only for a live order by a temporary PR.

Dated 7 December 2026: the four test products (`test-tshirt`, `test-item-a`, `test-item-b`, `test-item-c`) were removed at the owner's instruction. Their old orders keep display rows in `src/data/retired.json` (name and price, no colour or size). The `test` flag machinery is kept.

## The buyer

Arrives **suspicious**, not curious. They have been burned by a vendor who took the
money and went quiet, or know someone who has.

Every decision gets one test: **does this reduce suspicion or add to it?** Vagueness
adds. Specificity reduces. "Fast delivery" adds. "Nairobi, 5 working days" reduces.
Anything that cannot be checked is a liability however good it looks.

---

## The two systems

The site runs **two visual systems simultaneously**, chosen per product.

```js
product.photo === null  →  light system    (honest placeholder)
product.photo !== null  →  dark editorial  (the real thing)
```

The dark system does not degrade without photography — strip the product out and what
remains is an empty rectangle. So a product without a real photograph renders light,
with a kraft placeholder block, until it has one.

Never render a product dark with a placeholder inside it.

---

## Tokens

All live in `src/styles/tokens.css`. A raw hex or magic pixel value anywhere else is a bug.

### Dark editorial — default

```
--packing-dark   #0e0b07   canvas, every section ground
--tissue-cream   #f6efe2   all text, borders on interactive elements
--kraft-board    #3a2e1e   docket, capacity notice, filled button — only elevated solid
--twine          #4a4034   hairlines, dashed dividers, docket borders
--sisal          #a89c88   docket field labels, muted text
--foil-green     #2fbf8b   VERIFIABLE FACTS ONLY
--seal           #8c3a24   sold out, run closed. Docket Stock row, detail view only
```

### Light — products without photography

```
--paper          #f7f5f0   page ground
--ink            #17181a   headings, body, prices
--muted          #535659   secondary text
--kraft          #d9cfbc   placeholder blocks, docket ground
--dispatch       #0c6248   accent, same rule as foil-green
--rule           #e2ded5   hairlines
```

### The accent rule — both systems

`--foil-green` and `--dispatch` mean exactly one thing: **you can check this.**

Permitted: lead time, dispatch point, stock status, capacity remaining, run counts.
Forbidden: headlines, decoration, button fills, hover states, the logo, anything else.

One misuse destroys its meaning across the whole site. This is the single most important
constraint in this file.

### Contrast — verified, do not revert

`--sisal`, `--foil-green` and `--kraft-deep` were each corrected after failing WCAG AA on
the surface they actually sit on. `--sisal` took two passes: #7a6e5c to #8f8371 to
#a89c88, because the first correction fixed `--foil-green` and left sisal at 3.56:1 on
Kraft Board behind a comment claiming both were done. `--seal` is fill-only for the same
reason — as text it fails on both grounds.

`--muted` and `--dispatch` were corrected the same way, at 3.32:1 and 3.44:1 on `--kraft`.
That is the light system's docket ground, so those two set every field label and every
checkable fact on a site where every product still renders light. Neither pairing was in
the table, which is why the miss reached four tokens rather than one.

Any new token gets computed against every surface it will sit on, not eyeballed, and
`node scripts/contrast.mjs` reads the real values out of `tokens.css` to prove it.
Which surfaces those are is derived, not recalled: `verify.mjs` V9 computes the reachable
set from the scope blocks at the foot of this file's token list and fails on any pairing
missing a row. **Never add a token to a scope block without running both scripts.**

---

## Fonts

Two families. Both free, both variable, both self-hosted. Never load from a CDN.

| Family | Use | Weights |
|---|---|---|
| **Archivo** | Everything readable — headings, body, nav, buttons | 400, 500, 600 |
| **JetBrains Mono** | Data only — dockets, prices, quantities, lead times, order codes | 400, 500 |

The typeface switch is the signal. When type goes mono, the reader is looking at a fact.
Never set prose in mono. Never set docket data in Archivo.

```
--t-docket   12px / 1.7  / +0.06em   mono
--t-label    12px / 1.4  / +0.08em   uppercase
--t-caption  14px / 1.4
--t-body-sm  17px / 1.5
--t-body     26px / 1.3              mixed case, weight 400 — the only prose voice
--t-heading  clamp(28px, 6vw, 38px) / 0.9   uppercase, weight 500
--t-display  clamp(30px, 8vw, 48px) / 0.9   uppercase, weight 500
```

`--t-body` is the product-description register, not a document default. It is opt-in
via `.prose` — the one paragraph per product section. UI copy, dense copy and plain
paragraphs are `--t-body-sm`. Setting every `<p>` to 26px makes the interface shout.

Line-height 0.9 at display is the signature: uppercase letterforms overlap their line
bounds and stack as solid form rather than sitting in lines. Do not loosen it.

Weight ceiling 600, and 600 only in the logo. Nothing else above 500.

---

## Layout

- Max content width **1240px**, gutter 32px desktop / 20px mobile
- Radius: **2px** every surface. **999px** buttons. **0px** inputs. Nothing else
- Borders 1px solid or dashed. **Never a shadow, anywhere, for anything**
- Depth is the single luminance step from canvas to Kraft Board
- Product reveals 100vh desktop, `min-height: 620px` mobile. **One product per section**
- Category and listing pages drop the 100vh rhythm — browsing and choosing are different jobs
- Left-aligned. Headings may centre; body copy never does

## Components

**Consignment docket** — the signature element. Kraft ground, 1px Twine border, 2px
radius, mono. Two-column grid: field labels uppercase Sisal, values Tissue Cream,
checkable facts in Foil Green. Fields: contents, lead time, dispatch, min order, status.
Never decorated, animated, or shadowed. On every product.

**Capacity notice** — replaces every countdown and urgency badge. Real production figure,
real cut-off date, mono, figure in Foil Green. When the date passes it turns Seal and
reads closed. **Every number must be true. If it cannot be verified, the component does
not render.**

**Dispatch rule** — dashed Twine hairline interrupted mid-span by a mono uppercase fact.
A divider with nothing to say is vertical space instead.

**Closed stamp** — sold out, run closed, cut-off passed. `--seal` **fill** with Tissue
Cream on top, 2px radius, mono at `--t-docket`, uppercase. Seal is never a text colour:
it fails contrast on both grounds, and a closed run should read as stamped, not tinted.
The product stays visible — visible sold-out history is evidence that other people
bought.

**The stamp belongs to the docket. One per page, always.** The docket's Stock row is its
only home: that is where a buyer looks for facts, and stating checkable status is the
component's whole job. Everywhere else — cards, product page actions, listings — sold-out
status is stated in **`--fg-muted` mono, uppercase, no fill**. Mono keeps it in the data
register without spending the colour.

**That wording covers short status labels, not sentences.** "Sold out" on a card, in a
docket row, beside an action — those are data, and mono is the register for data. The line
on a product page explaining that a product cannot be ordered is **prose, and prose is
never set in mono**: it is Archivo at `--t-body-sm` in `--fg-muted`, which is what the
typography rules above already require. A rule about labels must not be read as licence to
mono-case a paragraph. No gate can tell these apart, so the distinction lives here.

**And the docket only spends it in a detail view.** `Docket` takes `detail`, which defaults
to **off**; the product page passes it and nothing else does. A homepage reveal is not a
detail view — it carries a *See the details* button pointing at the page that is. The
default is the load-bearing part, not the prop: it fails toward the muted state the way
tokens fail toward light and V7 fails toward requiring a background, so a new surface
composing `Docket` renders quietly rather than loudly. A component that forgets to opt in
costs nothing; one that spends the colour by accident costs it everywhere.

This is not a style preference. On a grid of three or nine sold-out cards the fills stop
reading as exceptional and start reading as the page's colour scheme, and a second stamp
80px below the first says the same thing twice. Both drain the one colour that means
*closed*. Reserve the fill for the detail view, where a single product is under
examination. Never hide the product to avoid the problem — say it in muted mono.

**Buttons** — filled pill (Kraft Board fill, cream text) or ghost pill (transparent, 1px
cream border). One filled button per section maximum.

**Disabled** is `--fg-muted` text, **`--fg-muted` outline**, no fill, `cursor: not-allowed`,
`aria-disabled`. Never the accent. Not `--border`: on paper that resolves to `--rule` at
1.23:1, which leaves the control with no visible edge — and a disabled control that stops
looking like a control defeats the whole reason for rendering it instead of hiding it.
Three rules, all learned the hard way:

- **Opacity is never how a disabled state is expressed.** Fading a filled pill halves the
  contrast of its label against the ground, so the one state that most needs to be read
  becomes the least readable on the page. Use a token measured against the surface it
  sits on
- **A disabled control is never an anchor.** An `<a href>` with `aria-disabled` still
  navigates on click and on Enter. `pointer-events: none` hides that rather than fixing
  it, and it suppresses the not-allowed cursor while leaving the keyboard path open. Drop
  the href instead
- **Set the full `border` shorthand, never `border-color` alone.** A variant that supplies
  no border of its own would otherwise render the disabled state with no outline at all.
  The state must not depend on another rule having got there first

A disabled action is never removed from the page. A missing button leaves the buyer unsure
whether the page is broken or the product unbuyable, and that ambiguity is the suspicion
this whole system exists to reduce. Render it disabled and say why in one line.

**Inputs** — underline only. 1px bottom border, no box, no fill. Focus adds a 2px Foil
Green bottom border. The one place the accent touches an interactive element, and it is
a state, not a fill.

---

## Banned — no exceptions

Gradients of any kind · gradient text · glassmorphism or `backdrop-blur` · pill badges
above headlines · three-column icon grids · centred body copy · font weights above 600 ·
dark heroes with radial glows · scroll-triggered animation · fade-up-on-scroll · parallax ·
bento grids · drop shadows · emoji anywhere including code comments · 3D blobs · mesh
gradients · stock illustration · decorative icons (the balloons in "Campaign motion" are the one exception) · skeleton loaders · countdown timers ·
"only N left" · fake stock counts · testimonials or star ratings before real reviews
exist · exit-intent popups · "someone just bought this" notifications

## Banned words

*elevate · unlock · seamless · supercharge · effortless · transform · curated · timeless ·
luxury · premium · bespoke · signature · aura · moments · journey · experience · discover ·
founded on a passion for · born from a love of*

The banned-words list governs copy the site writes. It does not govern the names of products, which the owner chooses. This exemption covers only these names: Signature Jogger, The Femme Aura, Auraflex.

No exclamation marks. No "simply", "just", or "please". No "we" if it is one person.

## Copy rules

- **Sentence case for products and prose. Uppercase for nav, labels, headings, buttons**
- Product names the owner chose are exempt from the sentence-case rule and appear as written, including in the order list. This covers only product names of the form 'Name: Descriptor' as they appear in src/data/products.json.
- Uppercase applies to the primary nav. Footer links are sentence case at caption size, and the email address must never be transformed.
- Product names say what the thing is
- Concrete nouns and numbers instead of adjectives
- Prices always visible. Never "contact for price" under KSh 10,000
- Delivery as a **date**, not a duration. "Thursday 14 August", not "5–7 days"
- **Lead time is both, by context, and the distinction is not decoration.** On a card
  or in a docket it is a property of the product and reads as a duration — "5 working
  days". On a product page, at checkout and on the confirmation it is a **date**,
  because that is where the buyer is acting on a commitment, and a duration there asks
  them to do arithmetic before they can trust you. Do not flatten these into one
- Buttons keep their verb through the flow: "Add to order" → "Added to order"
- Errors say what happened, how to fix it, and carry a phone number. Never "something
  went wrong"

---

## Motion

Transitions 200–300ms on `cubic-bezier(0.625, 0.05, 0, 1)`. Opacity, transform and
border-colour only. The campaign rise in "Campaign motion" is the one place a longer, linear transform is allowed. Never spring, bounce, animated hue, scroll-jacking, or parallax.

One elaborate moment permitted site-wide: the box-opening or fold sequence on a product
page. Image sequence, under 400KB, lazy-loaded, tap-triggered, below the fold. It answers
"what is actually in it" — it is not atmosphere.

### Campaign motion — one named exception

The box-opening sequence stays the one elaborate moment on a product page. This is a second,
named exception, not a loosening of the rule above it, and it is narrower on purpose.

**Where:** `/black-november` and nowhere else. **When:** only while `src/data/campaign.json`
says the campaign is live. The build does not emit the motion classes once `endsOn` has
passed, and a follow-up PR removes the CSS within seven days of `endsOn`.

**Allowed on that page, CSS only, zero JavaScript:**
- Balloons: one inline SVG shape defined once and reused, flat fills from existing
  tokens (no new token, no accent), rising and swaying on `transform` for one pass, then gone.
  At most eleven on desktop and five under 640px. They are never a button, a link or a stock
  illustration.
- A spotlight: product cards that already exist in the listing take turns, one at a time, with
  a single soft pulse of at most 280ms and a zoom of at most 1.06, then settle at rest.
  Photographs only: a placeholder never zooms.
- Linear timing for the rise is allowed. Everything else keeps the site easing.

**Required:**
- A Pause motion control that works without JavaScript, 44px, keyboard operable.
- `prefers-reduced-motion: reduce` shows nothing moving and no balloons.
- No element flashes more than once per 2 seconds, and no pulse covers more than the
  card it belongs to.
- The page stays under the 1MB budget and adds no `.js` file and no inline script.

**Still banned here, no exception:** looping forever, scroll-triggered motion, parallax,
countdown timers, "only N left", glows, gradients, shadows, sound, and any element that
moves after the user has pressed Pause.

Everything respects `prefers-reduced-motion`.

## Imagery

Real photographs only. **No AI-generated product imagery. No AI-generated people. No
supplier photos in production. No stock lifestyle. No blank mockups presented as products.** (Exception: see Rendered imagery below.)

One surface, one light, one angle, one 3:4 crop, across every product. AVIF with a WebP
fallback, three widths, lazy below the fold, **explicit width and height on every image**.

**One narrower case: a render too small for 1200 ships at 400 and 800.** It applies only to a product marked `photoKind: "render"` under "Rendered imagery" below; `scripts/images.mjs` writes the widths it made, and V27 holds them. It buys renders shipping at their honest resolution, with nothing upscaled. It costs sharpness: a 3x phone showing one at full width stretches 800px, so it looks slightly soft. A real photograph still ships at 400, 800 and 1200, and is refused if it cannot.

**A photograph enters the repo through `scripts/images.mjs` and no other way.** Sources
stay outside version control — several that have passed through `assets-source/` are
other companies' product photography, which this file bans outright. The script takes a
slug, a source path and the alt text a person wrote, emits AVIF and WebP at 400/800/1200
from one centred 3:4 crop, and writes the `photos` array into `products.json` with the
dimensions read back off the encoded file. It refuses to upscale, refuses to invent alt
text, and refuses to write a file over 200KB.

**Never hand-edit the `photos` array.** `src/lib/products.ts` throws at build time on an
entry the script would not have produced, because `systemFor()` is now `photos.length > 0`
and a count is only safe when every entry is real. Filenames carry a hash of the source
bytes and the encoding recipe, which is what makes the one-year `immutable` cache header
in `public/_headers` an honest promise instead of a hope.

**Every image renders through `Gallery.astro`, including the absence of one.** It takes
`detail`, which defaults to **off**, on the same reasoning as `Docket`'s: on, it renders
every photograph with the first eager at high fetch priority; off, the first photograph
only, lazily. The product page is the one surface that opts in. A card that forgot to opt
out would pull nine eager full-width images over a metered connection with nothing on the
page looking wrong.

Where no real photograph exists: light system, kraft placeholder block, product name in
mono. An honest placeholder beats a dishonest photograph.

**One placeholder, never one per photograph the product might have had.** `photos.length
=== 0` renders exactly one `.photo-pending`. Four kraft blocks stacked down a page
announce the same absence four times and read as broken rather than honest, which inverts
the only reason the placeholder exists. The absence is one fact; it is stated once.

### Rendered imagery — one named, temporary exception

Until a real photograph exists for a product, that product may use a render supplied by
the owner, under every condition below. A condition that fails means the render is not
used. The placeholder rule above still applies to any product without one.

- **Disclosed, always.** A product that uses a render carries `photoKind: "render"` in
  `products.json`. By the owner's decision on 19 November 2026 no caption prints under a
  render on any surface, the hero included: the line "Studio render. Not a photograph of
  the garment." is removed everywhere. The build still requires `photoKind`, which is how
  the site knows which pictures are renders.
- **The colour line on the product page states which colour the pictures show.** "Shown in {first colour}.", or "Photographed in {first colour}." where `photoKind` is `"photograph"`. It is not the render-disclosure caption removed on 19 November 2026, and it does not say or imply anything about renders.
- **The garment shown is the garment shipped.** Colour, print, placement and cut match
  what the buyer receives. A render of a design that is not being sold, or sold in a
  different colour, is not used. The owner confirms this per image before it is added.
- **No invented people as evidence.** A person in a render is never described as a
  customer, never named, never quoted, never used as a testimonial or "worn by" claim.
- **Each image stands alone.** Renders of one
  product may differ in backdrop or setting. The lead image (`-1`) is a studio-backdrop or
  flat-on-white render, never a setting with a visible wall or floor.
- **Lead rule, clarified 2 December 2026 at the owner's instruction.** The rule above bans a setting with a visible wall or floor. A plain studio backdrop with a soft floor edge is permitted for owner-supplied renders. The owner accepted the brown-backdrop leads on `tee-white-three-cats` (images 1, 2 and 4) and `tee-white-line-art-face` on that reading.
- **It expires per product.** The day a real photograph of that product goes through
  `scripts/images.mjs`, its render is removed and `photoKind` becomes `"photograph"`.
  This exception does not cover a new product by default. One extension, narrower than
  the rule it extends: a product that is on order and has never been held (`incoming`
  set, stock 0) may use renders supplied by the owner, because no real photograph of it
  can exist yet. The render shows the garment as ordered, and the owner confirms that per
  image against the order specification before the render is added. When the pieces
  arrive, and before `stock` is set above 0, the owner compares the real garment with its
  render. A render that does not match is removed that day, and the product returns to
  the placeholder rule. The extension ends for that product the day a real photograph
  goes through `scripts/images.mjs`.
- **The build knows.** `src/lib/products.ts` throws on a product that has photos and no
  valid `photoKind`.

One further extension, by the owner's decision on 18 November 2026: `tee-white-three-cats`, `tee-white-line-art-face`, `tee-white-yellow-hands`, `tee-white-woman-with-drink`, `hoodie-m-chest-logo`, `tracksuit-sleeve-stripes-m-logo` and `tracksuit-m-logo` may use owner-supplied renders while `stock` is above 0, because the owner states he holds 20 of each. `tracksuit-m-logo` is on that list because the owner stated on 30 November 2026 that he holds 20 Foundation Sets. `pajamas-red-buffalo-check`, `pajamas-fair-isle` and `pajamas-green-santa-cookies` are on that list because the owner stated on 30 November 2026 that he holds 20 of each set and confirmed each lead image matches the garment he holds. Every other condition in this section applies unchanged: the owner's per-image confirmation against what he holds, a studio-backdrop lead, and removal the day a real photograph of that product goes through `scripts/images.mjs`. The extension ends for each product on that day. It covers no other product.

Three further entries, each dated 2 December 2026 and each at the owner's instruction in that session. `tee-trust-no-one` may use owner-supplied renders while `stock` is above 0. `tee-kwani-mi-hudo` may use owner-supplied renders while `stock` is above 0. `tee-trust-gods-plan` may use owner-supplied renders while `stock` is above 0. Each entry ends the day a real photograph of that product goes through `scripts/images.mjs`, and the renders are removed that day. The owner confirmed in chat on 2 December 2026 that the renders for `tee-trust-no-one`, `tee-kwani-mi-hudo` and `tee-trust-gods-plan` match the black tees he holds, and instructed that they ship as they are. A person in any of these renders is never described as a customer, never named, never quoted, and never used as a "worn by" or testimonial claim. Every other condition in this section applies unchanged. It covers no other product.

One further entry, dated 2 December 2026, at the owner's instruction in that session: the renders replaced on `tee-white-three-cats`, `tee-white-line-art-face` and `tee-white-yellow-hands` are owner-supplied, and the owner confirmed in chat that they match the white tees he holds. They are valid while each product's `stock` is above 0, and each ends the day a real photograph of that product goes through `scripts/images.mjs`. A person in any of these renders is never described as a customer, never named and never quoted. Every other condition in this section applies unchanged. It covers no other product.

One further line, dated 2 December 2026, in the owner's words: "The renders match the tees I hold: a black slashed M on the white tees and a white M on the joggers." This is the owner's confirmation for `tee-white-three-cats`, `tee-white-line-art-face` and `tee-white-yellow-hands`. It adds no claim about the garment beyond what he stated, and it covers no other product.

One further entry, dated 2 December 2026, at the owner's instruction in that session: the Black galleries on `tee-white-line-art-face` (four renders) and `tee-white-yellow-hands` (one render) are owner-supplied, and the owner confirmed in chat that they match the black tees he holds. They are valid while each product's `stock` is above 0, and each ends the day a real photograph of that product goes through `scripts/images.mjs`. A person in any of these renders is never described as a customer, never named and never quoted. Every other condition in this section applies unchanged. It covers no other product.

One further line, dated 2 December 2026, at the owner's instruction: the owner states that every tee is sold in Regular fit and Oversized fit in S to XL, that the stock figure is one shared total per tee across every colour, fit and size, and that the five black-print tees are available in Black, White, Blue, Red and Grey.

One further line, dated 2 December 2026, at the owner's instruction: nine tees offer Black, White, Blue, Red and Grey: `tee-do-i-look-like-i-care`, `tee-trust-gods-plan`, `tee-trust-no-one`, `tee-kwani-mi-hudo`, `tee-lion-back-print`, `tee-white-woman-with-drink`, `tee-white-three-cats`, `tee-white-line-art-face` and `tee-white-yellow-hands`. `crew-tee` does not. Blue, Red and Grey have no pictures, and the product page says which colour the picture shows.

One further extension, narrower than the rule it extends, for the homepage hero: **one** group render of several existing products may stand as the hero picture, written to `site.json` by `scripts/images.mjs --hero`. Every garment in it has a slug that exists in `products.json`, and `src/lib/hero.ts` throws at build on one that does not. The owner has confirmed each garment in it against its order specification, per garment, before it is added. By the owner's decision on 19 November 2026 the hero carries no legend and no caption. People in it are never described as customers, never named, never quoted. There is no second hero render and no group render anywhere else. The extension ends the day a real photograph goes through `scripts/images.mjs` for the hero, and the render is removed that day.

One further extension, by the owner's decision on 2 December 2026, for the homepage Christmas banner: **one** AI-rendered image containing a woman, `christmas-banner-800.654d1028.webp` with its `-1200` and AVIF siblings in `public/img/`, written to `site.json` `christmasBanner` by `scripts/images.mjs --banner`, for `pajamas-red-buffalo-check` only and only while that product's `stock` is above 0. It is its own surface: the single-product banner is not the group hero, shares nothing with `heroImage` or `--hero`, and the "studio-backdrop lead" rule governs product pages and does not apply to it. The woman is never described as a customer, never named, never quoted, never used as a "worn by" or testimonial claim, and no caption prints under it. The owner confirmed in chat on 2 December 2026 that this render matches the buffalo-check set he holds. The extension ends the day a real photograph of that product goes through `scripts/images.mjs`, and the banner is removed that day.

One further entry, dated 2 December 2026, at the owner's instruction in that session: `tee-white-woman-with-drink` now uses two owner-supplied renders: one white front, and one black front in its Black gallery. The owner confirmed in chat that both match the garment he holds, with the slashed M at the chest and the Dramatic print, and that the red and black check trousers in them are acceptable with the product description saying they are not included. They are valid while the product's `stock` is above 0, and end the day a real photograph of that product goes through `scripts/images.mjs`. A person in any of these renders is never described as a customer, never named and never quoted. Every other condition in this section applies unchanged. It covers no other product.

Everything else in this section stands, including: the pipeline through
`scripts/images.mjs`, the 200KB file limit, explicit width and height, and the rule
that nothing is hand-edited into the `photos` array.

## Performance — pass/fail, not aspirational

Kenyan mobile traffic on metered bundles.

- Homepage transfer **under 500KB**. Any page under 1MB
- LCP **under 2.5s on throttled 3G**
- Text renders before any image completes. Zero render-blocking JS
- No hero video below 480px — a still renders instead
- Cart is the only client-side JS, apart from the Meta pixel it loads (see Stack). `client:idle`, never `client:load`. There is no
  framework here, so `client:idle` is a guarantee to build rather than a directive to
  write: the cart is a plain `<script>` in `Base.astro`, which Astro bundles and
  references as `type="module"`, and everything it does is deferred again behind
  `requestIdleCallback`. It ships as one named file — `dist/_astro/cart.<hash>.js`,
  named by a plugin in `astro.config.mjs` because Astro's own name records which
  template held the tag and not what the file is. `assetsInlineLimit: 0` keeps it a
  file at all; Astro inlines a small hoisted script by default, which is how one
  script silently becomes one copy per page
- Touch targets 44px minimum
- **No single image file over 200KB.** V14 enforces it on `public/img/`, where the file
  enters the repo, rather than on `dist/`, where catching it is already too late
- **Caching is decided by whether the filename changes when the bytes do.** Content-
  addressed paths — `/img/*`, `/_astro/*` — are `immutable` for a year. HTML is
  `no-cache`, which keeps the copy and revalidates it: not `no-store`, which makes every
  visit a full download on a metered bundle, and not a `max-age`, which would serve a
  stale stock figure or price for its duration. `/fonts/*` is the exception to watch —
  those two names carry no hash, so `immutable` there means a re-subset must ship under
  a new filename

Test on a real phone on mobile data before every deploy. Not on wifi. A scheduled rebuild
of an unchanged `main` is exempt, and the day campaign dates are set, a test build with the
campaign live is made and the owner tries its preview on a phone first.

## Security

- **Never build a card form.** M-Pesa is the only payment method. STK Push sends a prompt
  to the buyer's own phone and they enter their PIN there — no card or PIN field is ever
  rendered on this domain, and the buyer never leaves it either
- **Never commit secrets.** Daraja credentials live in Cloudflare environment variables,
  read only inside `functions/`
- Re-price server-side from our own catalogue. Never trust a client price
- The M-Pesa callback is unauthenticated — Safaricom does not sign it. Unguessable path,
  IP allowlist, idempotent by `CheckoutRequestID`, never trust the amount in the body
- **An STK prompt is not a payment.** Only a callback or a successful status query marks
  an order paid
- Payment code is the highest-risk in the repo. Every change read line by line

## Legal

- No licensed characters, no third-party trademarks, in imagery or copy. Ever
- Naming a service in plain text to say where a link goes or how a payment is made (M-Pesa, WhatsApp, Facebook, Instagram) is allowed. Logos, wordmarks, icons and branded products are not.
- Exception, decided by Ric, 28 Nov 2026: the footer's three links to MomentAura's own profiles (Facebook, Instagram, WhatsApp) may carry a single-colour inline SVG glyph of that platform beside the visible text label. Single colour only, set by currentColor. No gradient, no brand colour, no raster image. Footer only. Every other use of a third-party logo, wordmark or icon stays banned.
- Footer and contact-page links to the shop's own WhatsApp, Facebook and Instagram profiles may carry that platform's own mark, unmodified, drawn in `currentColor`, beside the visible text label, inside a 44px touch target. No brand colours, no other third-party mark anywhere, no mark used decoratively. This is the only exception to the logo ban. An icon that is a labelled link is functional; the "decorative icons" ban is about the other kind.
- Privacy policy and a working marketing opt-out ship with the first deploy. The Meta pixel's
  opt-outs are the Global Privacy Control signal, blocking `connect.facebook.net`, Meta's own
  ad settings and the contact page, all named on `/privacy`; there is no checkbox for it.
- Never state a stock figure, capacity, date or lead time that is not true

---

## How to work in this repo

- **One branch per build step, branched from current `main`, then PR, merge, delete.**
  Never commit a step directly to `main`. The gates catch constraint violations, not
  design mistakes — nothing in `contrast.mjs` or `verify.mjs` can tell you a hero is
  empty, a rhythm is wrong, or a docket reads badly. A pull request is the only place
  those surface before they ship
- Build components, not pages. Pages compose components
- Product data lives in `src/data/products.json`. Never hardcode a product into a template
- Prefer deleting to adding. If a section can be cut without losing information, cut it
- Every colour, size and space comes from a token
- `global.css` imports `tokens.css`. Never import `tokens.css` separately in a page or
  a component — one import path only, so the custom properties can never be undefined.
  A page that imports only `global.css` gets both; a page that imports only `tokens.css`
  gets a stylesheet that builds clean and renders unstyled
- **Any new or changed colour token requires `node scripts/contrast.mjs` to pass before
  commit.** It reads `tokens.css` directly and asserts every pairing in its `PAIRINGS`
  table. Do not eyeball it. This rule failed four times on eyeballing — `--sisal` shipped
  at 3.56:1 on Kraft Board behind a comment claiming it had been corrected, `--kraft-deep`
  would have shipped at 1.5:1, and `--muted` and `--dispatch` sat at 3.32:1 and 3.44:1 on
  kraft, which is where every docket on the site puts them
- **You do not maintain the `PAIRINGS` table by remembering.** `verify.mjs` V9 derives the
  reachable set from the scope blocks in `tokens.css` — every token resolving as `--fg`,
  `--fg-muted` or `--accent` against every token resolving as `--bg` or `--surface` in the
  same scope — and fails if any of them has no row. All four misses above were the same
  miss: `--fg-muted` and `--accent` are scoped aliases, so one class puts them on two
  grounds per system without either being named anywhere. Nothing in the docket says
  "sisal on Kraft Board". Remap a semantic role, or add a system, and V9 tells you which
  pairings you have just created
- **Breakpoints are declared in the comment at the top of `tokens.css` and written
  literally in every `@media` query.** `var()` does not work in a media prelude, so a
  breakpoint cannot be a token. There are three — 640px, 900px and 1100px. Read them there,
  change them there and in the queries together. Media preludes are the one place a
  raw pixel value is expected
- **V12 asserts that no internal link in `dist/` goes nowhere.** The nav and footer
  carried links to `/delivery`, `/contact`, `/about`, `/privacy` and `/track` from step 2,
  and all five 404'd until step 10 — eight steps, on a site whose premise is that a buyer
  arrives suspicious. Nothing in the build was unhappy about it: Astro does not know which
  hrefs a template invented, and every page rendered perfectly. A dead link is the cheapest
  confirmation a buyer can get that a shop is abandoned
- **V14 covers the three image failures nothing else can see.** Every `<img>` in `dist/`
  carries `width`, `height` and `alt`; every image URL a page emits resolves to a file
  that was actually built; no file in `public/img/` exceeds 200KB. None of these is
  visible from a desk: the build is happy, the gates are green, the page renders, and
  the cost lands on a buyer in Nairobi on a metered bundle who never says anything.
  The URL half is V12's argument applied to images, and the stakes are higher — a dead
  link is found by clicking, a dead `<img>` is a broken picture sitting on the page whose
  whole job is to prove there is a real product behind it
- **V4's page budget counts photography now, and it did not before.** It weighed markup,
  fonts and the cart, which was complete only while no page had an image. It would have
  kept passing the day the shoot landed — five reveals at 70KB each is 350KB of a 500KB
  homepage arriving without a number on the report moving. It charges each page for one
  file per `<img>`, the largest WebP candidate, and charges two pictures once only
  when every candidate URL and every `sizes` value match: a `<picture>` offers six
  renditions and the browser fetches one, so counting all six would be a figure nobody
  pays, and WebP at the top width is both the fallback format and what a 3x phone at
  400px actually asks for. Counting the 400w file would flatter the number on the exact
  device the budget exists to protect
- **V2b exempts a media-condition list wherever it is written, not just a media prelude.**
  `var()` does not resolve in one, which is a language limit rather than a discipline
  failure, and `sizes` on an `<img>` is the second place the language has one. Without it
  `srcset` does nothing: a browser with no width to work from assumes 100vw and pulls the
  1200px file onto every phone. The carve-out is the condition, so a raw dimension beside
  one on the same line is still caught, and the breakpoints inside are the same three
  declared at the top of `tokens.css`
- `node scripts/verify.mjs` checks the rest: no raw hex outside `tokens.css`, the accent
  confined to its sanctioned sites, the closed stamp contained to `Docket.astro`
  and counted at no more than one Seal fill per built page, the `PAIRINGS` table complete
  against the reachable set, the banned-construct list, and page weight against budget.
- **V3 pins the accent to named selectors, not to a count.** There are two sanctioned
  uses and CLAUDE.md names both in prose: the docket's fact row in `global.css`, and the
  2px focus underline on `Field.astro`'s input — "the one place the accent touches an
  interactive element, and it is a state, not a fill". The check was "exactly one
  reference" until step 8 added the second, and a bare count of two would then have
  accepted any two references anywhere. Two wrong ones pass a count; they do not pass a
  table of file plus selector. A new use fails whatever the total, and moving a sanctioned
  one fails until the table is edited on purpose — which is the point, because editing it
  is the decision being made out loud
- **V4 counts the scripts, and it is a budget rather than an absence.** It asserted zero
  JavaScript until step 7 shipped the cart — the one exception this file has always
  named — so it moved from absence to containment rather than being relaxed: exactly one
  `.js` in `dist/`, named `cart.<hash>.js`, under 7.5KB, referenced by that same one URL
  from every page, and no inline `<script>` body anywhere in the output. Absence needs no
  judgement and a budget nobody counts becomes a comment, which is why the loosening had
  to buy a tighter rule somewhere else.
  **The byte budget has moved four times — 5KB to 6.5KB at step 8, 6.5KB to 7KB at step
  10, 7KB to 7.5KB at step 13, and 7.5KB to 9KB on 7 December 2026 — and 7.5KB was called
  final until the owner overrode it in writing for the Meta pixel, which is recorded beside
  the constant in `verify.mjs` as STEP 14. Nothing was shrunk first, and that is stated there
  as a miss. 9KB is now the ceiling.** Step 8 paid for the checkout submit
  and the confirmation screen; step 10 paid for order lookup, the sixth job this one script
  does; step 13 paid for the payment-status poll on the confirmation screen. Every raise is
  argued in `verify.mjs` beside the constant, and that is the only place the number may
  ever be argued.
  **Shrink first, and shrink more than you raise.** Step 10 removed roughly 930 bytes —
  one `q()` for thirty-one `querySelector` calls, one constant for nine `"aria-disabled"`
  literals, one `send()` for both forms' fetch-and-busy-button dance, one `clearErrors()`,
  one `say()`, one `toOrder()` — and still missed by 62. What was rejected to close that
  62 is the part worth remembering: folding the checkout submit and the tracking submit
  into one generic form handler would have fitted, and would have buried the payment path
  in an eight-parameter abstraction that this file requires to be read line by line. **A
  budget is never worth making the money code harder to read.** A budget that follows
  whatever the file happens to weigh is not a budget, and that starts with one raise
  nobody wrote down
- **The cart stores slug and quantity only. Never a name, a price or a stock figure.**
  This is a security property, not an implementation detail, and step 8 must not weaken
  it. localStorage is the buyer's own disk: anything the cart writes there, a buyer can
  edit, and anything the site later reads back it has to distrust. Storing only a slug and
  an integer means a tampered value can inflate a quantity and nothing else — it cannot
  invent a product, move a price, or claim stock that does not exist, because those three
  are rendered into the page from `products.json` at build time and looked up by slug.
  Cache a price into storage and the tampering surface stops being a quantity and becomes
  the order total.
  It is also why `/order` renders every product as a hidden line and reveals what is in
  the order, rather than building markup in the browser. Nothing crosses out of storage
  into the DOM: the only values the script writes are numbers it computed and text the
  page itself handed it. No `innerHTML`, anywhere, ever.
  The quantity is still a client value and still not trusted. It is capped on read, and
  step 8 re-prices server-side from our own catalogue regardless. This is the client-side
  half of the Security section's "never trust a client price", not a substitute for it
- **Step 8 added a second key, `momentaura.placed.v1`, and it obeys the same rule.** It
  holds the slugs and quantities of the order just placed, plus the order reference the
  server minted, so the confirmation screen can still say what was bought after the order
  itself has been cleared. Still no name, no price, no stock: the amounts on that screen
  are looked up from the catalogue rendered into the page, exactly as `/order` does.
  It holds no delivery county and no fee. The confirmation's Subtotal, Delivery and
  Total come from `/api/mpesa/status`, which returns them as the order recorded them —
  not from today's fee table, which would put a changed fee on an old order — and only
  once the CheckoutRequestID and the reference both match.
  The reference is the one value that crosses from storage into the DOM, so it is checked
  against the shape `stk.js` mints before it is written, and a snapshot that fails
  discards whole. It goes in through `textContent`, which cannot inject markup — the test
  is not about injection but about proving that what appears under "your order reference"
  is a reference. **A reference is never trusted as an assertion that an order was paid.**
  Nothing on the confirmation screen claims the money arrived on its own: landing there
  only means the push was accepted, and `pollPaymentStatus()` is what turns that into
  "paid" — through the same `/api/mpesa/status` endpoint and `settle()` path the callback
  itself uses, so the two cannot disagree about what counts as paid
- **Colours and sizes widen the cart's stored shape, on purpose, and it is still only labels.**
  A product with `colours` or `sizes` in `products.json` is ordered from its own page, and
  its cart line is keyed `slug|colour|size`, the colour empty where there is none
  (`slug||M`); a product with neither is keyed by its slug alone. The cart still holds
  no name, price or stock: a colour and a size are two labels, matched against the rows
  the page rendered at build time (a key with no row is dropped) and again by
  `functions/api/_order.js` against the catalogue, which refuses a colour or size that is
  absent, unknown or switched off (`available: false`). Two combinations of one product are
  two lines; stock is still one figure per product, so `checkStock` and `markSold` sum the
  lines by slug. The stored order records the catalogue's `name` and `unitPrice` on each
  item, so an order for a product later removed from the catalogue still reads as what was bought. The editable
  surface is `src/data/products.json` (`colours`, `sizes[].available`, `colours[].photos`)
  and the allowed labels are `src/data/options.json`. This reverses two earlier statements:
  that the cart stores slug and quantity only, and that the size is chosen at checkout.
  Neither the checkout form nor the server takes a size any other way: a line saved before
  this, a sized product keyed by its slug alone, has no row on `/order` and is dropped.
- **`node scripts/mpesa-test.mjs` and `node scripts/track-test.mjs` guard the money and
  access paths, and both run on every commit.** `functions/` sits outside the Astro build:
  `contrast.mjs` reads `tokens.css` and `verify.mjs` walks `src/` and `dist/`, so a broken
  `stk.js`, callback handler or `track.js` would pass every other gate in this repo. Both
  run the shipped handlers on Node's own fetch primitives — the same ones the Workers
  runtime supplies — substituting only the catalogue and `fetch` itself, so a case can set
  real stock or a real Daraja response shape without editing the shipped code to make a
  test pass. What neither can prove is anything about a live Daraja shortcode, and
  BUILD-ORDER section 9 says so rather than implying otherwise
- All gates run on every commit via `.git/hooks/pre-commit`, and again in CI on every push
  — see `.github/workflows/gates.yml`. The hook catches a mistake before it is committed;
  CI catches the commit that shipped from a machine where nobody had run `cp
  scripts/pre-commit .git/hooks/pre-commit` yet

## Concurrency

**One agent per working tree.** Never run two sessions against this directory
simultaneously — concurrent writes produce silent overwrites and committed half-states.

**Before starting work, run `git status`.** If the tree contains changes this session did
not make, stop and report rather than building on top of them.

**Never run a command that discards uncommitted work by area** — no `git checkout .`, no
`git checkout -- <path>`, no `git stash`, no `git clean`. Another session may be working
in this tree, and a restore that reaches past your own edit takes their work with it and
reports nothing.

This is not hypothetical. Two sessions running against this directory deleted four config
files and a tarball mid-step, and a later stash pop left conflict markers across three
files including `_pending.js`.

## Prompting note

Ask for **structure**, never mood.

Good: "A product reveal section, 100vh, heading left at display size uppercase, product
image centred at 40% width, description and docket right."

Bad: "Make it look premium." Premium has no visual definition, so the model falls back to
its average — which is the generic result this file exists to prevent.
