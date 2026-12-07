/* The order. The only client-side JavaScript on the site, and it stays the only
 * one — CLAUDE.md: "If a feature needs a second script, it does not ship."
 *
 * localStorage only. No accounts, no server state, nothing to leak. The order is
 * a map of slug to quantity and nothing else: no names, no prices, no stock.
 * Those are rendered into the page at build time from products.json, so a
 * tampered storage value can inflate a quantity but can never invent a product,
 * a price or a stock figure. Step 8 re-prices server-side regardless.
 *
 * IDLE, NOT LOAD. CLAUDE.md specifies client:idle, and that directive belongs to
 * Astro's framework islands — there is no framework here, so the guarantee it
 * names has to be built rather than declared. The module is deferred by being a
 * module, and everything it does is deferred again behind requestIdleCallback,
 * so the order count cannot compete with first paint on a metered connection.
 * The fallback is a zero-delay timer rather than a fixed wait: a browser without
 * requestIdleCallback should still paint the count within the same frame budget.
 *
 * It fails toward an empty order the way tokens.css fails toward light. Storage
 * blocked, storage full, JSON corrupt, a slug no longer in the catalogue — every
 * one of those resolves to "nothing in the order", which is a state the page
 * already renders honestly and statically. None of them throws.
 */

const KEY = "momentaura.order.v1";

/* A ceiling, not a stock figure. It stops a stuck key or a hand-edited storage
 * value from rendering a five-digit quantity against a real price. Stock is what
 * actually gates an order, and it is checked separately below. */
const MAX_QTY = 99;

/* A line is keyed by what makes it a different thing to pack. A product with no
 * colours and no sizes is keyed by its slug alone; any other is keyed
 * slug|colour|size, the colour empty where there is none, and two colours or two
 * sizes of one product are two lines.
 *
 * THE KEY IS A LOOKUP, NOT A CLAIM. It is matched against the rows the page
 * rendered at build time and a key with no row is dropped, so a hand-edited value
 * can name nothing the shop does not sell. The server matches the same two labels
 * against the catalogue and re-prices regardless. */
type Order = Record<string, number>;
type Item = { slug: string; qty: number; colour?: string; size?: string };
/* join() reads an undefined colour or size as empty. */
const keyOf = (slug: string, colour?: string, size?: string): string => (colour || size ? [slug, colour, size].join("|") : slug);

/* How high this product can honestly go: the lower of the hard ceiling and what
 * is actually in stock, read from the figure the page rendered out of
 * products.json at build time.
 *
 * COURTESY, NOT A CONTROL, AND THE DISTINCTION IS THE WHOLE POINT. Clamping here
 * stops an honest buyer being walked to checkout with a quantity that will be
 * refused there, which is a failure at the worst moment in the flow. It is not
 * what stops the order. Everything on this side of the wire is the buyer's own
 * machine to edit, so a clamp here decides nothing that costs money:
 * functions/api/mpesa/stk.js re-reads stock from the catalogue and rejects the
 * line by name with the real figure. That check is the enforcement. This one
 * must never be mistaken for it, and must never be the reason the server check
 * is thought unnecessary — same division as re-pricing, for the same reason.
 *
 * A missing or unreadable figure falls back to MAX_QTY rather than to zero. This
 * is the convenience layer, and a convenience that blocks a real order because a
 * data attribute went missing has done more damage than the refusal it exists to
 * prevent. Failing open is correct here precisely because the server does not. */
const ceiling = (stock?: string): number => (stock && !isNaN(+stock) ? Math.min(MAX_QTY, +stock) : MAX_QTY);

const units = (order: Order): number =>
  Object.values(order).reduce((total, qty) => total + qty, 0);

/* Every read is defensive. This value comes off the buyer's own disk, which
 * means it survives a deploy that renamed a product, an unrelated tab writing
 * the same key, and a person with devtools open. Anything that is not an integer
 * quantity of at least one is dropped rather than repaired. */
function read(): Order {
  let parsed: unknown;
  try {
    /* Blocked storage throws here, an absent key reads as "" and JSON.parse("")
       throws: one catch, one answer, an empty order. */
    parsed = JSON.parse(localStorage.getItem(KEY) ?? "");
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};

  const order: Order = {};
  for (const [slug, qty] of Object.entries(parsed as Record<string, unknown>)) {
    if (!Number.isInteger(qty) || (qty as number) < 1) continue;
    order[slug] = Math.min(qty as number, MAX_QTY);
  }
  return order;
}

/* Storage can be full or blocked — Safari private browsing throws on write. The
 * page keeps working off the in-memory order; only persistence is lost, and an
 * order that silently fails to persist is a better outcome than a thrown
 * exception taking the quantity steppers down with it. */
function write(order: Order): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(order));
  } catch {
    /* Intentionally empty. See above. */
  }
}

let order = read();

/* Thirty-one calls to document.querySelector, nine string literals reading
 * OFF. Neither is interesting, and together they were most of a
 * kilobyte of a budget that exists to keep this file from becoming an
 * application. Shrinking before raising the budget is the rule CLAUDE.md
 * records, and this is where the slack was. */
const q = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T | null =>
  root.querySelector<T>(selector);

const qa = (selector: string): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(selector)];

const OFF = "aria-disabled";

/* Eleven listeners, each of which was `if (el) el.addEventListener(...)`. A page
 * that lacks the element simply has nothing to listen on. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const on = (el: EventTarget | null, type: string, handler: (event: any) => unknown) =>
  el?.addEventListener(type, handler);

/* Sets an attribute, or removes it for null: the pair every enable/disable below
 * was writing out by hand. */
const attr = (el: HTMLElement, name: string, value: string | null | undefined) =>
  value == null ? el.removeAttribute(name) : el.setAttribute(name, value);

/* Whether a control is in its disabled state. aria-disabled is a label and not a
 * behaviour, so every handler asks this before it acts. */
const isOff = (el: HTMLElement) => el.getAttribute(OFF) === "true";

/* Reveals the one [data-status] block named `outcome`, hides the rest. Shared
 * by /track's lookup result and /order-received's payment poll — both render
 * one of a small set of named outcomes and nothing else, and two copies of
 * "hide all, show one" is exactly the kind of drift CLAUDE.md's storage rule
 * warns about elsewhere in this file. */
function showStatus(outcome: string): void {
  for (const state of qa("[data-status]")) state.hidden = state.dataset.status !== outcome;
}

/* What an order cost (and on /track, where it is going), AS RECORDED, already
 * formatted by the server. Shared by /track's lookup and /order-received's
 * payment poll, which both answer with the same breakdown from _amounts.js.
 * Each [data-fill] names its key; one the server did not send hides its line,
 * which is how an order placed before delivery fees shows a total and nothing
 * it does not have. textContent, so an area typed as markup arrives as text. */
function fill(breakdown?: Record<string, string>): void {
  for (const slot of qa("[data-fill]")) {
    const value = breakdown?.[slot.dataset.fill!];
    slot.textContent = value ?? "";
    /* Missing hides the row, which is how an order without a promo code shows no
     * promo line. The sentence around the code is the page's; only the code is
     * written here. */
    slot.parentElement!.hidden = value == null;
  }
}

/* ---------- the nav count ----------
 *
 * Present on every page, because a count that is live on two page types and
 * silent on the rest says nothing on the pages where the buyer is browsing.
 * Hidden entirely at zero: an empty indicator on a first visit is noise
 * advertising a feature they have not used.
 *
 * It server-renders hidden, so a browser with JavaScript off never sees a count
 * of zero standing in for a count it cannot compute. */
const countLink = q("[data-order-count]");
const countValue = q("[data-order-units]");

function paintCount(): void {
  if (!countLink || !countValue) return;
  const total = units(order);
  countValue.textContent = `${total}`;
  countLink.hidden = !total;
}

/* ---------- the product page ---------- */

const addButton = q("[data-add]");
const addedNote = q("[data-added]");
const addedCount = q("[data-added-count]");

/* The colour and size the buyer has chosen on this page. Native radios and a
 * native <select>, rendered by the page; the script only reads them. */
const sizePick = q<HTMLSelectElement>("[data-field=size]");
const chosen = (): string =>
  keyOf(addButton!.dataset.slug!, q<HTMLInputElement>("[name=colour]:checked")?.value, sizePick?.value);

function paintAdded(): void {
  if (!addButton || !addedNote || !addedCount) return;
  const qty = order[chosen()] ?? 0;
  addedNote.hidden = !qty;
  addedCount.textContent = `${qty}`;
  /* The verb is kept through the flow. CLAUDE.md: "Add to order" becomes
   * "Added to order" — never "In cart", never a tick. */
  addButton.textContent = `Add${qty ? "ed" : ""} to order`;
}

/* ---------- the Meta pixel ----------
 *
 * Added at the owner's instruction on 7 December 2026, and recorded in CLAUDE.md
 * and beside the budget in verify.mjs. It is the second job a visitor's browser
 * does for an advertiser rather than for the buyer, so it is held narrow:
 *
 *   - it loads only on the production host, so a preview deploy or a developer's
 *     machine never reports a visit as one
 *   - it does not load at all when the browser sends Global Privacy Control
 *   - body[data-px] is absent on a test product and on /track
 *   - automatic configuration is switched off, so the pixel reads no form field
 *     and detects no button click on its own
 *   - nothing personal is passed: a product slug, a price, a currency and, once
 *     M-Pesa confirms, the order total. No name, no phone, no address
 *
 * The script itself is loaded from here, at idle, so no page carries a tag and
 * V4's "no inline script anywhere" still holds on the HTML. */
const PX =
  location.hostname === "momentaurastores.co.ke" && !(navigator as any).globalPrivacyControl
    ? document.body.dataset.px
    : undefined;

const track = (event: string, data?: object, eventID?: string): void =>
  (self as any).fbq?.("track", event, data, { eventID });

/* One Purchase per order reference per tab: a refresh of /order-received runs
 * the poll again, and a second Purchase would count the same sale twice. */
const once = (key: string): boolean => {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
};

function pixel(pageView: boolean): void {
  if (!PX) return;
  const w: any = self;
  const f: any = (w.fbq = function () {
    f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments);
  });
  w._fbq = f;
  f.push = f;
  f.loaded = true;
  f.version = "2.0";
  f.queue = [];
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(s);
  f("set", "autoConfig", false, PX);
  f("init", PX);
  pageView && f("track", "PageView");
}

const item = () => ({
  content_ids: [addButton!.dataset.slug],
  content_type: "product",
  value: +addButton!.dataset.price!,
  currency: "KES",
});

if (addButton) {
  on(addButton, "click", (event) => {
    /* THE CHECK. aria-disabled does not prevent activation — it is a label for
     * assistive technology, not a behaviour — and pointer-events: none is gone
     * from this codebase deliberately, because it suppressed the not-allowed
     * cursor while leaving the keyboard path wide open. Without this branch a
     * disabled "Add to order" adds to the order, on click and on Enter. */
    if (isOff(addButton)) return event.preventDefault();

    /* A size is part of the line, so it has to be chosen before there is one. */
    if (sizePick && !sizePick.value) return setFieldError("size", addButton.dataset.pick ?? "");

    /* Courtesy clamp — see ceiling(). At the limit this does nothing rather
       than adding a unit that checkout would refuse. */
    const slug = chosen();
    const next = (order[slug] ?? 0) + 1;
    if (next > ceiling(addButton.dataset.stock)) return;

    order[slug] = next;
    write(order);
    paintCount();
    paintAdded();
    track("AddToCart", item());
  });
}

/* ---------- the order page ----------
 *
 * Every product in the catalogue renders as a hidden line at build time and is
 * revealed when it is in the order. Nothing is templated in the browser: no
 * innerHTML, no string-built markup, no product name or price crossing out of
 * storage into the DOM. The only values this script writes are numbers it
 * computed and text the page itself handed it. */
/* Looked up before the painters are defined, because paintOrder() below
 * branches on whether this page is the confirmation screen. Which painter owns
 * the [data-line] rows is a property of the page, so it is settled once, here,
 * rather than inferred at each call. */
const received = q("[data-received]");
const receivedNone = q("[data-received-none]");

const lines = qa("[data-line]");
/* A visible row for a product that exists to test the shop. No event is sent for it. */
const testy = () => lines.some((line) => !line.hidden && line.dataset.test);
const emptyState = q("[data-order-empty]");
const liveState = q("[data-order-live]");
const totalValue = q("[data-order-total]");
const blockedNote = q("[data-order-blocked]");
const checkout = q("[data-checkout]");

/* The county <select> on /checkout. The fee preview is read off the chosen
 * option's data-fee — rendered from site.json at build time, the same way a
 * line's price is — and never out of storage. /order-received has no copy: it
 * shows the fee the order recorded, from /api/mpesa/status. */
const county = q<HTMLSelectElement>("[name=county]");

/* The delivery or pickup radio that is chosen. The form posts it as `way` with the
 * rest of its fields, so the submit needs nothing; this is for the preview and for
 * the promo check, which prices a pickup without a delivery fee. */
const picked = () => q<HTMLInputElement>("[name=way]:checked");

/* A promo code the server has just accepted for THIS order, held for the life of
 * the page and never written anywhere: not to the order key, not to the placed
 * snapshot. Both values came back from /api/promo/check: the canonical code, and
 * the total payable for the county chosen when it was asked. This page never
 * learns what the code takes off and computes none of it. `total` is absent when
 * no county was chosen. Cleared on any edit to the field (below), on a change of
 * county, and by a refusal from the push. */
let promo: { code: string; total?: number } | null = null;
const promoRow = q("[data-promo]");

/* Which answer may still be applied. Bumped when Apply starts, on every edit to
 * the field, and when the push refuses the code; a response applies only if it
 * still holds the value it was sent with. One number covers the answer that
 * arrives after the field changed and the answer that arrives after the push
 * has already said the code is no good. */
let seq = 0;

/* Read once, before anything can strip it. A blocked checkout drops its href
 * rather than leaning on aria-disabled to stop navigation — the rule
 * Button.astro already encodes for the build-time case, applied at runtime. */
const checkoutHref = checkout?.getAttribute("href");

const text = (selector: string, value: string | number, root: ParentNode = document): void => {
  const node = q(selector, root);
  if (node) node.textContent = value as string;
};

/* A list of {slug, qty} into the map the painters take. Both callers get one
 * off a wire or a disk they do not control — the confirmation screen from local
 * storage, the tracking page from a response — so both validate, and validating
 * in one place is what stops the looser of the two drifting. */
const toOrder = (items: Item[] | undefined): Order => {
  const out: Order = {};
  for (const item of items ?? []) {
    if (typeof item.slug !== "string" || !Number.isInteger(item.qty)) continue;
    const key = keyOf(item.slug, item.colour, item.size);
    out[key] = item.qty;
    /* A coloured line with NO row of its own (a product that has left the
       catalogue has one row, keyed by its slug, and no colours) takes the sum. A
       line that has its row is drawn there and nowhere else, so it is never also
       added into the plain-slug row. */
    if (key !== item.slug && !lines.some((line) => line.dataset.key === key)) out[item.slug] = (out[item.slug] ?? 0) + item.qty;
  }
  return out;
};

/* Reveals the lines named in `quantities`, writes each one's quantity and
 * amount and the order total, and hands back the lines it revealed.
 *
 * Both painters want exactly this and then one thing each — /order wants the
 * first sold-out line, /order-received wants the longest lead time — so the
 * shared half is written once and each caller walks the revealed lines for its
 * own. Two copies of this loop is how a receipt and the page that produced it
 * come to disagree about what a line costs, and that is the disagreement on
 * this site that would cost the most. */
function paintLines(quantities: Order): HTMLElement[] {
  /* Matches price() in src/lib/products.ts. Integer KSh in the data, formatted
   * only at the edge, and the same locale on both sides so a line total and the
   * unit price above it can never disagree about how a thousand is punctuated.
   * Only this function formats money, so it lives here. */
  const money = (value: number): string => `KSh ${value.toLocaleString("en-KE")}`;

  let total = 0;

  for (const line of lines) {
    const qty = quantities[line.dataset.key!] ?? 0;
    line.hidden = !qty;
    if (!qty) continue;

    const sum = +line.dataset.price! * qty;
    total += sum;
    text("[data-qty]", qty, line);
    text("[data-line-total]", money(sum), line);
  }

  if (totalValue) totalValue.textContent = money(total);
  if (promoRow) {
    promoRow.hidden = !promo;
    if (promo) text("[data-promo-code]", promo.code, promoRow);
  }

  /* DELIVERY, AS A PREVIEW. Only once a county is chosen — the placeholder
   * option carries no data-fee — so the page never shows a total that is
   * missing its fee; until then the Delivery and Total lines keep the page's
   * own "Choose a county". The fee charged is recomputed by the server from
   * the county key, never read from here. Free is written as Free. */
  /* HOW IT IS RECEIVED. The way radios carry what the preview needs as data
   * attributes written by the page: a pickup option has data-fee="0" (a pickup
   * costs nothing, so no county is needed), the deposit option has data-half,
   * and each carries the button's verb. Delivery has no data-fee and falls
   * through to the county. Every figure here is a preview: the server reads only
   * the way's name and prices the order itself. */
  const way = picked();
  const fee = way?.dataset.fee ?? county?.selectedOptions[0]?.dataset.fee;
  /* What the order comes to, or null while no fee is known (a delivery with no
   * county yet). With a code, the server's total for this county or pickup;
   * without one, the items and the fee. */
  const due = fee == null ? null : (promo?.total ?? total + +fee);
  /* What is left to pay at pickup: half the total rounded DOWN for a deposit
   * (>> 1 is floor for a whole number of shillings), so the deposit is the
   * half rounded UP, as the server computes it, and nothing for a full payment. */
  const rest = due && way?.dataset.half ? due >> 1 : 0;
  /* ALWAYS PAINTED, in the unknown state too. Painting only when a fee was known
   * left a pickup's "Free", its total and its button on screen after the buyer
   * went back to delivery with no county chosen. With no fee the lines say what
   * the page said before anything was chosen, and the button returns to the
   * checked radio's own wording with no figure. */
  const ask = "Choose a county";
  text("[data-order-fee]", due == null ? ask : +fee! ? money(+fee!) : "Free");
  text("[data-order-due]", due == null ? ask : money(due));
  /* What is paid now is on the button, so the summary adds only what is left. */
  text("[data-order-balance]", money(rest));
  /* Not while a submit is in flight: the button is saying "Sending the
   * payment prompt" then, and send() restores the label it captured, so the
   * submit handler repaints after every restore instead (below). Without
   * both halves, a county changed mid-request left the button promising the
   * old total next to a summary showing the new one. */
  if (submitButton && !isOff(submitButton)) {
    submitButton.textContent = (way ?? submitButton).dataset.pay + (due == null ? "" : ` — ${money(due - rest)}`);
  }
  return lines.filter((line) => !line.hidden);
}

function paintOrder(): void {
  if (!lines.length) return;

  /* ONLY THE PAGES THAT SHOW THE LIVE ORDER. Three other screens now render the
   * same [data-line] rows and fill them from somewhere else: /order-received
   * from the snapshot taken at submit, /track from what the server returned.
   * Letting this painter loose on those walks every line back to whatever is in
   * the cart right now — zero on the confirmation screen, because the order was
   * cleared when it was placed, and somebody else's basket on a tracked order.
   *
   * The guard is the presence of the live-order UI rather than a list of pages
   * to skip, so a fourth screen composing these rows is excluded by default
   * instead of by remembering to add it here. Same direction of failure as
   * Docket's `detail` prop: opting in is the loud thing. */
  if (!liveState && !emptyState) return;

  /* The first sold-out line only. Naming one product is a specific
   * instruction; listing three is a wall to parse before they can act. */
  const soldOut = paintLines(order).find((line) => +line.dataset.stock! === 0);
  const blocked = soldOut ? soldOut.dataset.name! : null;

  const empty = !units(order);
  if (emptyState) emptyState.hidden = !empty;
  if (liveState) liveState.hidden = empty;

  /* Nothing in the order is sold out. Said once: it is asked five times below. */
  const clear = blocked === null;
  if (blockedNote) blockedNote.hidden = clear;
  if (!clear) {
    /* The sentence after the name is the page's: data-text on the note. */
    say(blockedNote, blocked + blockedNote?.dataset.text);
  }

  if (checkout) {
    attr(checkout, OFF, clear ? null : "true");
    attr(checkout, "aria-describedby", clear ? null : "order-blocked");
    attr(checkout, "href", clear ? checkoutHref : null);
  }
}

/* A slug that is no longer in the catalogue is dropped here and nowhere else,
 * because this is the only page that knows the whole catalogue. Left in place it
 * would hold the nav count above the number of lines the order page can show,
 * which is the count quietly lying. */
if (lines.length) {
  /* Every change to the order ends the same way: stored, counted, painted. */
  const save = () => {
    write(order);
    paintCount();
    paintOrder();
  };
  const known = new Set(lines.filter((line) => !line.dataset.retired).map((line) => line.dataset.key));
  for (const slug of Object.keys(order)) {
    if (!known.has(slug)) {
      delete order[slug];
      write(order);
    }
  }

  for (const line of lines) {
    const slug = line.dataset.key!;

    const step = (by: number) => {
      const current = order[slug] ?? 0;

      /* Courtesy clamp — see ceiling(). It refuses an increase past what is in
       * stock and NEVER LOWERS WHAT IS ALREADY THERE. A line that sold out
       * while it sat in the order, or one already above stock, stays visible at
       * the quantity the buyer chose and is blocked by the order page and named
       * by the server. Trimming it to fit would be silently dropping part of an
       * order, which is the one thing this must not do. Going down is always
       * allowed: that is the buyer removing the problem themselves. */
      const capped =
        by > 0 && current + by > ceiling(line.dataset.stock) ? current : current + by;

      if (capped < 1) delete order[slug];
      else order[slug] = capped;
      save();
    };

    const down = q("[data-qty-down]", line);
    const up = q("[data-qty-up]", line);
    const remove = q("[data-remove]", line);

    on(down, "click", () => step(-1));
    on(up, "click", () => step(1));
    on(remove, "click", () => {
      delete order[slug];
      save();
    });
  }

  on(q("[data-clear]"), "click", () => {
    order = {};
    save();
  });
}

/* ---------- checkout ----------
 *
 * The form posts slugs and quantities. IT DOES NOT POST A PRICE, and the
 * endpoint has no field to read one from — a client that can set its own price
 * sets it to zero. Every figure the buyer is charged is computed server-side
 * from our own catalogue.
 *
 * The summary on this page is painted by paintOrder() above, because /checkout
 * carries the same [data-line] rows as /order. One painter, both pages.
 */

/* What the buyer has ordered, as the list of slug and quantity every endpoint here
 * is sent. Nothing else about an item is ever on this side of the wire. */
const basket = (): Item[] =>
  Object.entries(order).map(([key, qty]) => {
    const [slug, colour, size] = key.split("|");
    return { slug, qty, colour, size };
  });

const form = q<HTMLFormElement>("[data-checkout-form]");
const submitButton = q("[data-checkout-submit]");
const formError = q("[data-checkout-error]");

/* What was ordered, kept only so the confirmation screen can show it after the
 * order itself has been cleared. Slug and quantity, exactly like the order — no
 * name, no price, no stock. The amount on that screen is looked up from the
 * catalogue rendered into the page, never read back out of storage. */
const PLACED = "momentaura.placed.v1";

/* The shape stk.js mints, checked before the value is put on the screen.
 *
 * CLAUDE.md's storage rule ends "nothing crosses out of storage into the DOM:
 * the only values the script writes are numbers it computed and text the page
 * itself handed it". The reference is the one value step 8 adds to that
 * crossing — it is minted by the server, kept on the buyer's own disk, and
 * read back as text. textContent cannot inject markup, so the exposure is not
 * an injection one; the point of the test is that what gets displayed under
 * the words "your order reference" is proved to BE a reference rather than
 * whatever else ended up in that key. A snapshot that fails it is discarded
 * whole, the same way read() drops a quantity that is not an integer. */
const REFERENCE = /^MA-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/* CheckoutRequestID has no fixed shape in Daraja's own docs beyond "a string",
 * so this is a sanity floor rather than a format check: non-empty, and short
 * enough that nothing absurd ends up round-tripped into a fetch body. */
const isCheckoutRequestId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length < 100;

/* Put a message where the buyer will see it, and reveal it. Three sites wrote
 * these two lines out: the dropped connection inside send(), and each form's
 * own failure path. */
const say = (slot: HTMLElement | null, message: string) => {
  if (slot) {
    slot.textContent = message;
    slot.hidden = false;
  }
};

/* Sets or clears the message under one field. When there is a message it also
 * moves focus there, because the two callers wanted exactly that and each was
 * looking the same input up a second time to do it — the correction and the
 * caret belong together anyway: a message under a field the buyer has scrolled
 * past is a form that looks like it did nothing. */
const setFieldError = (field: string, message: string | null) => {
  const input = q(`[data-field="${field}"]`);
  const slot = q(`[data-field-error="${field}"]`);
  const clear = message === null;
  if (slot) {
    slot.textContent = message ?? "";
    slot.hidden = clear;
  }
  if (input) {
    attr(input, "aria-invalid", clear ? null : "true");
    if (!clear) input.focus();
  }
};

/* Both forms clear the same way: every field message off, then every message
 * the page marks data-msg (the line above the button and the dropped-connection
 * notes). Every one on the page rather than a list per form — each page carries
 * its own, and a list is a second place to forget a new one. Hidden only, never
 * blanked: a slot's own wording lives in its markup. */
const clearErrors = () => {
  for (const field of qa("[data-field-error]")) setFieldError(field.dataset.fieldError!, null);
  for (const note of qa("[data-msg]")) note.hidden = true;
};

/* The two forms on this site do the same five things around one fetch: refuse a
 * second tap, say what is happening on the button, post JSON, read JSON back,
 * and put the connection failure somewhere the buyer can read it. Written twice
 * that is most of a kilobyte of the script budget spent saying the same thing,
 * and two places for a retry rule to drift apart.
 *
 * It does NOT restore the button on success. /checkout navigates away, and a
 * button that becomes live again while the page is still leaving is a second
 * checkout one impatient tap later. The caller restores when it stays put. */
type Sent = { status: number; body: Record<string, unknown>; restore: () => void };

/* The one way this script posts: JSON out, and the caller reads JSON back. */
const post = (url: string, payload: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

async function send(
  button: HTMLElement,
  url: string,
  payload: unknown,
  slot: HTMLElement | null
): Promise<Sent | null> {
  const label = button.textContent;
  attr(button, OFF, "true");
  /* What the button says while it waits is the page's: data-busy on the button. */
  button.textContent = button.dataset.busy!;

  const restore = () => {
    attr(button, OFF, null);
    button.textContent = label;
  };

  try {
    const response = await post(url, payload);
    return { status: response.status, body: await response.json(), restore };
  } catch {
    /* The connection, not the far end. Which one it was matters: "the payment
     * failed" would be a claim about the buyer's money we are not in a position
     * to make. */
    restore();
    /* The sentence is the page's: data-dropped on the slot, written in the
     * template with the shop number, the way every other message here carries
     * one. This only reveals it. */
    say(slot, slot?.dataset.dropped ?? "");
    return null;
  }
}

if (form && submitButton) {
  on(form, "submit", async (event) => {
    event.preventDefault();
    if (isOff(submitButton)) return;

    clearErrors();

    const items = basket();
    if (!items.length) return;

    const sent = await send(
      submitButton,
      "/api/mpesa/stk",
      /* Every field the form has — name, phone, email, county, area, landmark
       * — by name, plus the items. No price and no fee: the server reads neither
       * and the form has no field for either. */
      { items, ...Object.fromEntries(new FormData(form)) },
      formError
    );
    /* send() has already restored the label it captured; repaint so the
     * button states the total for the county chosen now. */
    if (!sent) return paintOrder();

    const body = sent.body as {
      message?: string;
      field?: string;
      reference?: string;
      checkoutRequestId?: string;
    };

    /* AN STK PROMPT IS NOT A PAYMENT, and this branch does not claim one. A 200
     * here means Daraja accepted the push and the buyer's phone is about to
     * ring — /order-received is what polls for what actually happened. */
    if (sent.status === 200 && body.reference && isCheckoutRequestId(body.checkoutRequestId)) {
      /* Snapshot, then clear, then leave — in that order. If the tab dies
       * part-way the buyer keeps their order rather than losing it to a
       * confirmation screen that never rendered. */
      try {
        localStorage.setItem(
          PLACED,
          JSON.stringify({
            reference: body.reference,
            checkoutRequestId: body.checkoutRequestId,
            items,
            at: Date.now(),
          })
        );
      } catch {
        /* Storage refused. The order still goes through; only the local copy of
         * the receipt is lost, and the reference comes back in the URL. */
      }
      order = {};
      write(order);
      location.href = `/order-received/?ref=${encodeURIComponent(body.reference)}`;
      return;
    }

    if (body.field === "promo") {
      promo = null;
      seq++;
    }
    sent.restore();
    paintOrder();

    const message = body.message ?? formError!.dataset.fallback!;
    if (body.field && body.field !== "items") {
      setFieldError(body.field, message);
    } else say(formError, message);
  });
}

/* ---------- the promo field ----------
 *
 * ADVISORY. /api/promo/check says whether the code applies and what the order
 * would total; the push judges it again and its answer is final. This paints
 * what the check returned and computes nothing of its own: there is no discount
 * in the answer to compute with.
 *
 * ENTER APPLIES. Left alone, Enter in this field would submit the whole form,
 * and that sends the M-Pesa prompt: someone typing a code and pressing Go would
 * be asking for a payment they had not yet seen the total of. */
const promoField = q<HTMLInputElement>("[name=promo]");
const promoApply = q("[data-promo-apply]");
const promoNote = q("[data-promo-note]");

if (promoField && promoApply) {
  /* Set by a change of county while a code is applied or being checked: ask again,
   * for the latest county, once nothing is in flight. */
  let redo = false;

  const apply = async () => {
    const code = promoField.value.trim();
    if (!code || isOff(promoApply)) return;

    redo = false;
    clearErrors();
    const mine = ++seq;
    const sent = await send(
      promoApply,
      "/api/promo/check",
      { promo: code, lines: basket(), county: county?.value, way: picked()?.value },
      promoNote
    );
    if (!sent) return;
    sent.restore();
    if (redo) return apply();

    /* Superseded: the field changed, or the push refused the code, while this
     * was on its way. */
    if (mine !== seq) return;

    /* A refusal removes whatever was previewed BEFORE the message goes up: a
     * code that has just been refused must not leave its label on screen. */
    const body = sent.body as NonNullable<typeof promo> & { ok?: boolean; message?: string };
    promo = body.ok ? body : null;
    paintOrder();
    if (!body.ok) setFieldError("promo", body.message ?? null);
  };

  on(promoApply, "click", apply);
  /* The total is for one county, or for a pickup, so a change of either voids
   * every answer, held or in flight, and asks again if there was one. Apply
   * returns early while its button is busy; the request in flight sees redo and
   * asks when it is done. This is also what repaints the preview on those changes,
   * so there is no second listener for it. */
  for (const el of [county, ...qa("[name=way]")]) {
    on(el, "change", () => {
      redo = !!promo || isOff(promoApply);
      promo = null;
      seq++;
      paintOrder();
      if (redo) apply();
    });
  }
  on(promoField, "keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      apply();
    }
  });
  /* Any edit makes the preview stale, and so does the message about the last
   * answer. */
  on(promoField, "input", () => {
    promo = null;
    redo = false;
    seq++;
    setFieldError("promo", null);
    paintOrder();
  });
}

/* ---------- tracking an order ----------
 *
 * Reference plus phone, no account. The server decides whether those two match
 * an order; this only asks and paints the answer.
 *
 * NONE OF THE PROSE IS HERE. The four outcomes are written into track.astro as
 * hidden blocks and this reveals the one the server named, so the copy stays
 * reviewable in the file it belongs to and the script carries a status word
 * rather than four paragraphs. It also keeps the rule that nothing crosses from
 * a response into the DOM as markup: the status picks a selector, it is never
 * written into the page.
 */

const trackForm = q<HTMLFormElement>("[data-track-form]");
const trackButton = q("[data-track-submit]");
const trackError = q("[data-track-error]");
const trackResult = q("[data-track-result]");

if (trackForm && trackButton && trackResult) {
  on(trackForm, "submit", async (event) => {
    event.preventDefault();
    if (isOff(trackButton)) return;

    /* Every outcome goes, not just the result block. Not found sits outside it,
     * so hiding only the result leaves the last answer on screen underneath a
     * connection error — a buyer reading "that order cannot be found" about an
     * attempt that never reached the server. */
    clearErrors();
    trackResult.hidden = true;
    showStatus("");

    const sent = await send(
      trackButton,
      "/api/track",
      /* The form's own fields by name — reference and phone, which are the
       * two names the endpoint reads. */
      Object.fromEntries(new FormData(trackForm)),
      trackError
    );
    if (!sent) return;

    sent.restore();

    const body = sent.body as {
      status?: string;
      reference?: string;
      dispatchDate?: string;
      items?: Item[];
      breakdown?: Record<string, string>;
      message?: string;
      field?: string;
    };

    /* Not found is an OUTCOME, not an error. It is one more entry in the same
     * [data-status] set the page already carries, so the loop below reveals it
     * with no extra code — and because the prose lives on the page rather than
     * in the response, it can hold a real link to the contact page, which a
     * message written into textContent could never do. */
    const outcome =
      sent.status === 200 && body.reference && body.status
        ? body.status
        : sent.status === 404
          ? "notfound"
          : null;

    if (outcome === null) {
      /* A 400 the buyer can fix, or a 503 they cannot. Both belong above the
       * button, except the two fields they typed themselves — which the server
       * names by the same names the form uses, so no translation is needed. */
      const message = body.message ?? trackError!.dataset.fallback!;
      if (body.field) setFieldError(body.field, message);
      else say(trackError, message);
      return;
    }

    /* One of the set, and only one. Hiding them all first (above) means an
       outcome this script does not recognise shows nothing rather than the
       last one. */
    showStatus(outcome);

    if (outcome === "notfound") return;

    text("[data-track-ref]", body.reference ?? "");

    paintLines(toOrder(body.items));

    /* County, area, subtotal, delivery and total, and the arrival date: absent
     * unless the server sent one, and it arrives already formatted — a date is a
     * commitment and the server is what knows the lead times. It rides the same
     * fill() as the figures, so its line hides itself like theirs do, and a pickup
     * order's collection date arrives in the breakdown as `ready` instead. */
    fill({ ...body.breakdown, arrives: body.dispatchDate! });

    trackResult.hidden = false;
  });
}

/* ---------- the confirmation screen ----------
 *
 * Renders from the snapshot taken at submit, matched against the reference the
 * STK push sent us back with. It does not claim the payment succeeded on its
 * own: CLAUDE.md is explicit that only a callback or a status query marks an
 * order paid, so this page starts on "pending" and polls /api/mpesa/status —
 * the same endpoint the server-side grace window and idempotent settle() logic
 * already cover — until the answer is paid or failed, or polling gives up.
 */

/* 4s between polls, giving up past 8 minutes — well past CALLBACK_GRACE_MS
 * (90s) on the server. A phone that has not been unlocked yet, or a slow
 * network, is not unusual in the first minute or two, and giving up early
 * would send a buyer who is still mid-PIN-entry off to /track with nothing
 * there to find. Inlined rather than named: each is read at its one call site
 * below, and the comment above is the budget this file can afford to spend
 * explaining two numbers that would otherwise cost two more identifiers. */

/* Fire-and-forget, deliberately: nothing here blocks paint, and a network drop
 * just tries again on the next interval rather than surfacing a connection
 * error over a payment that may still be going through. */
function pollPaymentStatus(checkoutRequestId: string, reference: string, startedAt: number): void {
  const retry = () =>
    Date.now() - startedAt >= 480_000
      ? showStatus("stalled")
      : setTimeout(() => pollPaymentStatus(checkoutRequestId, reference, startedAt), 4_000);

  post("/api/mpesa/status", { checkoutRequestId, reference })
    .then((r) => r.json())
    .then((b: { status?: string; breakdown?: Record<string, string> }) => {
      /* Only an answer that proved the order — a 404 carries no status and
       * must not blank the Total line's fallback wording. */
      if (b.status) fill(b.breakdown);
      if (b.status === "paid") {
        const value = +(b.breakdown?.total ?? "").replace(/\D/g, "");
        value && !testy() && once(reference) && track("Purchase", { value, currency: "KES" }, reference);
      }
      b.status && b.status !== "pending" ? showStatus(b.status === "paid" ? "paid" : "failed") : retry();
    })
    .catch(retry);
}


/* Working days from today. Saturday and Sunday are not dispatch days, and a
 * duration on this screen would ask the buyer to do the arithmetic themselves
 * at the moment they are deciding whether to trust us. Public holidays are not
 * modelled: that needs a real calendar, and a date quietly wrong twice a year is
 * worse than one honest about counting working days only. */
function workingDaysFrom(days: number): Date {
  const date = new Date();
  while (days > 0) {
    date.setDate(date.getDate() + 1);
    /* getDay() % 6 is 0 for Sunday (0) and Saturday (6), and for no other day. */
    if (date.getDay() % 6) days--;
  }
  return date;
}

function paintReceived(): void {
  if (!received || !receivedNone) return;

  const wanted = new URLSearchParams(location.search).get("ref");
  /* The reference is read; it does not stay in the address, so the pixel never
   * reports a page address that carries it. The stored snapshot is what a
   * refresh reads, and a missing ?ref= already means "use the snapshot". */
  history.replaceState(null, "", location.pathname);

  let snapshot: {
    reference?: string;
    checkoutRequestId?: string;
    items?: Item[];
  } | null = null;
  try {
    const raw = localStorage.getItem(PLACED);
    if (raw) snapshot = JSON.parse(raw);
  } catch {
    /* Unreadable or malformed: the snapshot was never assigned, so it is still null. */
  }

  const usable =
    snapshot !== null &&
    Array.isArray(snapshot.items) &&
    snapshot.items.length > 0 &&
    typeof snapshot.reference === "string" &&
    REFERENCE.test(snapshot.reference) &&
    isCheckoutRequestId(snapshot.checkoutRequestId) &&
    /* The reference in the URL has to match the one we stored. Without this any
     * ?ref= would render the last order under a stranger's number. */
    (wanted === null || wanted === snapshot.reference);

  if (usable) {
    const placed = toOrder(snapshot!.items);

    text("[data-received-ref]", snapshot!.reference!);

    let longest = 0;
    let everyLineHasLead = true;

    for (const line of paintLines(placed)) {
      const lead = Number(line.dataset.lead);
      if (line.dataset.lead === "" || !Number.isFinite(lead)) everyLineHasLead = false;
      else longest = Math.max(longest, lead);
    }

    /* A DATE, never a duration. Rendered only when every line in the order has a
     * real lead time — one null and the order's arrival is unknown, and the
     * longest of the known ones would be a guess dressed as a commitment. */
    const dateLine = q("[data-received-date]");
    if (everyLineHasLead && longest > 0 && dateLine) {
      text(
        "[data-received-date-value]",
        workingDaysFrom(longest).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
        dateLine
      );
      dateLine.hidden = false;
    }

    received.hidden = false;
    receivedNone.hidden = true;

    /* Starts on "pending" — the markup's own default — and polls until Daraja
       has actually answered. isCheckoutRequestId() already proved the field
       above, so this cast is a formality, not a trust boundary. */
    pollPaymentStatus(snapshot!.checkoutRequestId!, snapshot!.reference!, Date.now());
  }
}

/* ---------- start ---------- */

/* The buyer changing colour or size changes which line "Added to order" is about. */
for (const input of qa("[name=colour],[data-field=size]")) {
  on(input, "change", () => {
    clearErrors();
    paintAdded();
    /* The chosen colour's gallery: its own image set, or the product's where it
       has none. The page rendered one per colour. */
    const colour = q<HTMLInputElement>("[name=colour]:checked")?.value;
    for (const g of qa("[data-colour-gallery]")) g.hidden = g.dataset.colourGallery !== colour;
  });
}

const start = () => {
  pixel(!received);
  paintCount();
  paintAdded();
  paintOrder();
  paintReceived();
  addButton && track("ViewContent", item());
  form && !testy() && track("InitiateCheckout");
};

/* requestIdleCallback where it exists, a zero-delay timer where it does not. */
(self.requestIdleCallback ?? setTimeout)(start);
