#!/usr/bin/env node
/* Exercises the M-Pesa endpoints — the four functions that settle money.
 *
 * Wrangler cannot be installed here: V1 asserts the dependency surface is Astro
 * and nothing else. So this runs the real handlers on Node's own primitives,
 * which are the same ones the Workers runtime provides — Request, Response, URL,
 * fetch, crypto.getRandomValues, btoa.
 *
 * WHAT IS REAL HERE: every line of stk.js, status.js, callback/[token].js,
 * _pending.js, _order.js and _daraja.js. The token cache, the EAT timestamp, the
 * base64 password, the response parsing, the error mapping, the idempotency and
 * the amount check are all the shipped code.
 *
 * WHAT IS SUBSTITUTED, and only this:
 *
 *   fetch()        stubbed at the HTTP boundary so Daraja's replies are
 *                  deterministic. _daraja.js itself is untouched and runs for
 *                  real against it — stubbing the module instead would have
 *                  tested the stub
 *   products.json  so a case can set real stock without editing the catalogue
 *                  this repo ships
 *   env.ORDERS     an in-memory KV standing in for the binding
 *
 * WHAT THIS CANNOT PROVE, and nothing here should be read as proving: that
 * Safaricom accepts these request bodies, that a real phone prompts, that a real
 * callback arrives from a real Safaricom IP, or that the production credentials
 * — which do not exist — work at all. There are no Daraja credentials in this
 * repo and no request has left the machine. See BUILD-ORDER section 9.
 *
 *   node scripts/mpesa-test.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { stripTypeScriptTypes } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = join(ROOT, "functions", "api");

/* ---------- copy the api tree, patching only the catalogue import ---------- */

const scratch = join(tmpdir(), `momentaura-mpesa-${Date.now()}`);
mkdirSync(scratch, { recursive: true });
cpSync(API, scratch, { recursive: true });

/* The scratch copy sits outside the repo, so nothing above it declares ESM and
   a .js file there loads as CommonJS — the shipped handlers are modules and
   their first import throws. Node looks for this file; the repo's own
   package.json is out of reach from tmp. */
writeFileSync(join(scratch, "package.json"), '{"type":"module"}\n', "utf8");

/* Every shipped file that prices from the catalogue: _order.js for the push, and
   promo/check.js for the preview. The same line is substituted in both, so the
   two price from one fixture and a case can compare what each of them says. */
for (const file of ["_order.js", "promo/check.js"]) {
  const path = join(scratch, file);
  const source = readFileSync(path, "utf8");
  const patched = source.replace(/^import catalogue from .*$/m, "const catalogue = globalThis.__catalogue;");
  if (patched === source) throw new Error(`could not find the catalogue import — has ${file} moved it?`);
  writeFileSync(path, patched, "utf8");
}

globalThis.__catalogue = [
  { slug: "crew-tee", name: "Crew tee", price: 650, stock: 6 },
  { slug: "faith-hoodie", name: "Faith hoodie", price: 3500, stock: 0 },
  /* Fixtures for the promo arithmetic, chosen for the figure rather than the
     product: 1,200 divides cleanly at 10 percent, 1,399 does not, 10 is the
     live-test price, and 1 is the floor the discount must never reach. */
  { slug: "tee-1200", name: "Tee 1200", price: 1200, stock: 50 },
  { slug: "tee-1399", name: "Tee 1399", price: 1399, stock: 50 },
  { slug: "ten-bob", name: "Ten bob", price: 10, stock: 50 },
  { slug: "one-bob", name: "One bob", price: 1, stock: 50 },
  /* A fixture, not shop data: no product in products.json has sizes yet. Two
     labels, one with measurements and one without, because the server reads
     only the label and must not care whether the chart could render. */
  {
    slug: "sized-tee",
    name: "Sized tee",
    price: 900,
    stock: 4,
    sizes: [
      { label: "M", chestCm: 52, lengthCm: 70 },
      { label: "L", chestCm: null, lengthCm: null },
    ],
  },
];

/* Stock fixtures for the sold: markers. Each carries the moment its figure was
   counted, which is what makes a sale before it irrelevant. tee-1 and tee-12 are
   named so that one is a prefix of the other as text: the trailing colon on the
   marker prefix is the only thing keeping their sales apart. */
/* Colour fixture. A colour product is ordered from its own page: colour and size
   ride on the item. Blue is switched off and XL is switched off, which is how the
   shop withdraws an option without deleting it. */
globalThis.__catalogue.push({
  slug: "colour-tee",
  name: "Colour tee",
  price: 1000,
  stock: 20,
  stockCountedAt: "2026-11-17T19:42:00+03:00",
  photos: [{ src: "/img/colour-tee-1-800.aaaa1111.webp", alt: "x", width: 800, height: 1067 }],
  colours: [
    { label: "Black", available: true },
    { label: "White", available: true, photos: [{ src: "/img/colour-tee-white-1-800.bbbb2222.webp", alt: "x", width: 800, height: 1067 }] },
    { label: "Blue", available: false },
  ],
  sizes: [
    { label: "M", chestCm: null, lengthCm: null },
    { label: "XL", chestCm: null, lengthCm: null, available: false },
    { label: "L", chestCm: null, lengthCm: null },
  ],
});

globalThis.__catalogue.push({
  slug: "ten-colour", name: "Ten colour", price: 10, stock: 5, stockCountedAt: "2026-11-17T19:42:00+03:00",
  colours: [{ label: "Black", available: true }], sizes: [{ label: "M", chestCm: null, lengthCm: null }],
});

const SHIPPED = JSON.parse(readFileSync(join(ROOT, "src", "data", "products.json"), "utf8"));

/* TEST PRODUCT FIXTURES. The shop ships none (removed 7 December 2026), so the
   T, W4 and TI cases bring their own: a KSh 10 shirt with colours and sizes, and
   three KSh 5 items, one with both, one with a colour only, one with neither.
   Here because _order.js indexes the catalogue when it is imported. */
const testFixture = (slug, name, price, options = {}) => ({
  slug, name, price, test: true, stock: 5, stockCountedAt: "2026-11-17T19:42:00+03:00", photos: [], leadTimeDays: null, ...options,
});
const labelled = (...labels) => labels.map((label) => ({ label, available: true }));
const TEST_TEE = testFixture("test-tshirt", "Test T-shirt", 10, { colours: labelled("Black", "White"), sizes: labelled("S", "M", "XL", "XXL") });
const OPEN_ITEMS = [
  testFixture("test-item-a", "Test item A", 5, { colours: labelled("Black", "White"), sizes: labelled("Regular M", "Oversized M") }),
  testFixture("test-item-b", "Test item B", 5, { colours: labelled("Black", "White"), sizes: [] }),
  testFixture("test-item-c", "Test item C", 5, { sizes: [] }),
];
globalThis.__catalogue.push(TEST_TEE, ...OPEN_ITEMS);
/* The nine shipped tees, for the W and X cases at the foot. */
for (const slug of ["tee-do-i-look-like-i-care", "tee-trust-gods-plan", "tee-trust-no-one", "tee-kwani-mi-hudo", "tee-lion-back-print", "tee-white-line-art-face", "tee-white-yellow-hands", "tee-white-three-cats", "tee-white-woman-with-drink"]) {
  globalThis.__catalogue.push({ ...SHIPPED.find((p) => p.slug === slug) });
}

const COUNTED = Date.parse("2026-11-17T19:42:00+03:00");
globalThis.__catalogue.push(
  { slug: "tee-1", name: "Tee 1", price: 1000, stock: 20, stockCountedAt: "2026-11-17T19:42:00+03:00" },
  { slug: "tee-12", name: "Tee 12", price: 1000, stock: 20, stockCountedAt: "2026-11-17T19:42:00+03:00" },
  { slug: "last-one", name: "Last one", price: 1000, stock: 1, stockCountedAt: "2026-11-17T19:42:00+03:00" }
);

/* The delivery fee table. Same move as the catalogue — the one import line in
   _site.js is substituted, because Node refuses a bare JSON import — but the
   value handed in is THE REAL site.json, read unedited, not a fixture. The fee
   cases below assert the figures a buyer is actually charged, so a fee changed
   in site.json without the test changing with it fails here, on purpose. */
const sitePath = join(scratch, "_site.js");
const siteSource = readFileSync(sitePath, "utf8");
const sitePatched = siteSource.replace(
  /^import site from .*$/m,
  "const site = globalThis.__site;"
);
if (sitePatched === siteSource) throw new Error("could not find the site.json import — has _site.js moved it?");
writeFileSync(sitePath, sitePatched, "utf8");

globalThis.__site = JSON.parse(readFileSync(join(ROOT, "src", "data", "site.json"), "utf8"));

const load = (rel) => import(pathToFileURL(join(scratch, rel)).href);

const { onRequest: stk } = await load("mpesa/stk.js");
const { onRequest: promoCheck } = await load("promo/check.js");
const { onRequest: status } = await load("mpesa/status.js");
const { onRequest: callback } = await load("mpesa/callback/[token].js");
const daraja = await load("_daraja.js");

/* ---------- the Daraja stub, at the HTTP boundary ---------- */

const SAFARICOM_IP = "196.201.214.200";
const TOKEN_PATH = "s3cr3t-callback-path";

/* The origin every request in this file is made to, and the one the callback URL
 * is asserted against. ONE CONSTANT, so the fixture and the assertion cannot
 * disagree — the CallBackURL check would otherwise pass by matching a literal
 * that nothing else in the file uses.
 *
 * It is momentaurastores.co.ke because that is the canonical domain
 * (src/data/site.json `url`, since phase-2-domain-crawl). The old domain was
 * replaced, and momentaura.co.ke before it was invented here and registered
 * nowhere — a test fixture naming a host that is not ours is a small untruth
 * in the one file that exists to catch untruths about the money path.
 *
 * IT IS NOT A CLAIM ABOUT WHAT MPESA_CALLBACK_ORIGIN HOLDS IN PRODUCTION. That
 * is a Cloudflare environment variable and may still be the .pages.dev URL.
 * The handler builds the URL from the env var and asserts nothing about the
 * host, so this value is the shape of the thing rather than a claim about
 * deployment. See BUILD-ORDER section 11. */
const ORIGIN = "https://momentaurastores.co.ke";

let darajaMode = "ok";
/* When an array, each push takes the next id from it, so two orders can be in
   flight at once. Null keeps the one id every other case in this file expects. */
let checkoutIds = null;
let tokenFetches = 0;
let pushes = [];
let queries = [];
let queryReply = { ResultCode: "0", ResultDesc: "The service request is processed successfully." };

const reply = (status, body) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

globalThis.fetch = async (url, init = {}) => {
  const href = String(url);

  if (href.includes("/oauth/v1/generate")) {
    tokenFetches++;
    if (darajaMode === "token_down") return reply(401, { errorMessage: "Invalid credentials CONSUMER_SECRET_LEAK" });
    if (darajaMode === "token_unreachable") throw new TypeError("network down CONSUMER_SECRET_LEAK");
    return reply(200, { access_token: "tok_" + tokenFetches, expires_in: "3599" });
  }

  if (href.includes("/mpesa/stkpush/v1/processrequest")) {
    pushes.push(JSON.parse(init.body));
    if (darajaMode === "push_http_error") return reply(500, "upstream exploded PASSKEY_LEAK");
    if (darajaMode === "push_unreachable") throw new TypeError("connect ETIMEDOUT PASSKEY_LEAK");
    if (darajaMode === "push_refused") {
      return reply(200, { ResponseCode: "1", ResponseDescription: "Invalid PhoneNumber PASSKEY_LEAK" });
    }
    if (darajaMode === "push_no_id") return reply(200, { ResponseCode: "0" });
    return reply(200, {
      MerchantRequestID: "mr-1",
      CheckoutRequestID: checkoutIds ? checkoutIds.shift() : "ws_CO_TEST_1",
      ResponseCode: "0",
      ResponseDescription: "Success. Request accepted for processing",
      CustomerMessage: "Success. Request accepted for processing",
    });
  }

  if (href.includes("/mpesa/stkpushquery/v1/query")) {
    queries.push(JSON.parse(init.body));
    if (darajaMode === "query_unreachable") throw new TypeError("connect ETIMEDOUT PASSKEY_LEAK");
    if (darajaMode === "query_processing") {
      return reply(500, { errorCode: "500.001.1001", errorMessage: "The transaction is being processed" });
    }
    return reply(200, queryReply);
  }

  throw new Error(`unexpected fetch to ${href}`);
};

/* ---------- an in-memory KV ---------- */

function makeKv() {
  const store = new Map();
  /* Workers KV keeps a small metadata object beside a value, set by put() and
     handed back by list() without a read per key. The sold: markers rely on it. */
  const meta = new Map();
  return {
    store,
    meta,
    /* Every prefix a list() was asked for, so a case can assert what was NOT
       listed as well as what failed. */
    listed: [],
    /* Every operation the code under test asked of KV. Reads include
       getWithMetadata(). The cost table in the PR is read off these. */
    ops: { list: 0, get: 0, put: 0 },
    /* The first list() of a prefix answers with an empty page that still carries a
       cursor, which a real list may do. */
    emptyFirstPage: false,
    /* list() answers incomplete and gives no cursor to continue from. */
    noCursor: false,
    failWrites: false,
    failReads: false,
    /* A predicate on the key, so ONE of an order's two writes can be failed
       while the other succeeds. Whole-store failure cannot express the case the
       mirror ordering exists for: KV up, the record settling, and only the
       buyer's copy not landing. */
    failWritesTo: null,
    failLists: false,
    /* When true, every operation gives up the turn first, so two requests running
       together interleave their reads and writes the way two isolates would. A
       read-then-write that is not safe under that shows up here and not in a
       harness whose every await resolves in order. */
    yieldOps: false,
    pageSize: 1000,
    async turn() {
      if (this.yieldOps) await new Promise((resolve) => setTimeout(resolve, 0));
    },
    /* Workers KV list(): keys under a prefix, in order, a page at a time, with a
       cursor until list_complete. */
    async list({ prefix = "", cursor } = {}) {
      await this.turn();
      this.listed.push(prefix);
      this.ops.list++;
      if (this.failLists) throw new Error("KV list failed");
      if (this.noCursor) return { keys: [], list_complete: false };
      if (this.emptyFirstPage && !cursor) return { keys: [], list_complete: false, cursor: "0" };
      const names = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0;
      const page = names.slice(from, from + this.pageSize);
      const done = from + this.pageSize >= names.length;
      return { keys: page.map((name) => (meta.has(name) ? { name, metadata: meta.get(name) } : { name })), list_complete: done, ...(done ? {} : { cursor: String(from + this.pageSize) }) };
    },
    async getWithMetadata(key) {
      await this.turn();
      this.ops.get++;
      if (this.failReads) throw new Error("KV read failed");
      const raw = store.get(key);
      return { value: raw === undefined ? null : raw, metadata: meta.has(key) ? meta.get(key) : null };
    },
    async get(key, type) {
      await this.turn();
      this.ops.get++;
      if (this.failReads) throw new Error("KV read failed");
      const raw = store.get(key);
      if (raw === undefined) return null;
      return type === "json" ? JSON.parse(raw) : raw;
    },
    async put(key, value, options = {}) {
      await this.turn();
      this.ops.put++;
      if (this.failWrites) throw new Error("KV write failed");
      if (this.failWritesTo && this.failWritesTo(key)) throw new Error("KV write failed");
      store.set(key, value);
      if (options.metadata !== undefined) meta.set(key, options.metadata);
      else meta.delete(key);
    },
  };
}

let kv;

const baseEnv = () => ({
  ORDERS: kv,
  MPESA_ENV: "sandbox",
  MPESA_CONSUMER_KEY: "ck",
  MPESA_CONSUMER_SECRET: "cs",
  MPESA_SHORTCODE: "174379",
  MPESA_PASSKEY: "pk",
  MPESA_CALLBACK_ORIGIN: ORIGIN,
  MPESA_CALLBACK_TOKEN: TOKEN_PATH,
});

function resetAll() {
  kv = makeKv();
  darajaMode = "ok";
  checkoutIds = null;
  pushes = [];
  queries = [];
  tokenFetches = 0;
  queryReply = { ResultCode: "0", ResultDesc: "ok" };
  daraja._resetTokenCache();
}

/* ---------- harness ---------- */

let passed = 0;
const failures = [];

async function check(label, fn) {
  resetAll();
  try {
    await fn();
    passed++;
    console.log(`  pass  ${label}`);
  } catch (error) {
    failures.push(`${label}\n          ${error.message}`);
    console.log(`  FAIL  ${label}`);
  }
}

const eq = (a, b, what) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
  }
};
const has = (h, n, what) => {
  if (!String(h).includes(n)) throw new Error(`${what}: ${JSON.stringify(String(h).slice(0, 200))} lacks ${JSON.stringify(n)}`);
};
const lacks = (h, n, what) => {
  if (String(h).includes(n)) throw new Error(`${what}: LEAKS ${JSON.stringify(n)}`);
};

/* Nairobi CBD is the free zone, so every amount this file asserted before
   delivery fees existed (2 x 650 = 1300) is still the amount pushed. The fee
   cases below change the county on purpose and say so. */
const ORDER = {
  items: [{ slug: "crew-tee", qty: 2 }],
  name: "Amina Wanjiru",
  phone: "0712345678",
  county: "nairobi-cbd",
  area: "Kilimani",
  landmark: "Blue gate beside the chemist",
};

const rawPushBody = (body, env = baseEnv()) =>
  stk({ request: new Request(`${ORIGIN}/api/mpesa/stk`, { method: "POST", body }), env });

const push = (body = ORDER, env = baseEnv()) =>
  stk({ request: new Request(`${ORIGIN}/api/mpesa/stk`, { method: "POST", body: JSON.stringify(body) }), env });

const askStatus = (body, env = baseEnv()) =>
  status({ request: new Request(`${ORIGIN}/api/mpesa/status`, { method: "POST", body: JSON.stringify(body) }), env });

const hit = (body, { token = TOKEN_PATH, ip = SAFARICOM_IP, env = baseEnv(), method = "POST" } = {}) =>
  callback({
    request: new Request(`${ORIGIN}/api/mpesa/callback/${token}`, {
      method,
      headers: { "CF-Connecting-IP": ip },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    }),
    env,
    params: { token },
  });

const callbackBody = ({ id = "ws_CO_TEST_1", code = 0, amount = 1300, receipt = "RGX1A2B3C4" } = {}) => ({
  Body: {
    stkCallback: {
      MerchantRequestID: "mr-1",
      CheckoutRequestID: id,
      ResultCode: code,
      ResultDesc: code === 0 ? "The service request is processed successfully." : "Request cancelled by user",
      ...(code === 0
        ? {
            CallbackMetadata: {
              Item: [
                { Name: "Amount", Value: amount },
                { Name: "MpesaReceiptNumber", Value: receipt },
                { Name: "PhoneNumber", Value: 254712345678 },
              ],
            },
          }
        : {}),
    },
  },
});

const record = async (id = "ws_CO_TEST_1") => await kv.get(id, "json");

/* A pushed order aged backwards, so the status query is past the 90-second grace
   and will actually ask Daraja. Up here with the other helpers because the
   callback tests reach for it too, not only the status-query section below. */
const pushThenAge = async (ms) => {
  const res = await push();
  const body = await res.json();
  const stored = await record();
  stored.pushedAt = Date.now() - ms;
  stored.createdAt = stored.pushedAt;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  return body;
};

console.log("\n  M-Pesa — STK push, callback, status query\n");

/* ================= the token ================= */

await check("the token is fetched once and reused across pushes", async () => {
  await push();
  await push();
  eq(tokenFetches, 1, "token fetches for two pushes");
});

await check("a token failure reads as unavailable, never as a declined payment", async () => {
  darajaMode = "token_down";
  const res = await push();
  eq(res.status, 503, "status");
  const text = await res.text();
  has(text, "not responding right now", "explains");
  has(text, "Nothing has been charged", "states what did not happen");
  lacks(text, "CONSUMER_SECRET_LEAK", "the upstream detail");
});

await check("the password is base64 of shortcode + passkey + timestamp, in EAT", async () => {
  const stamp = daraja.timestamp(new Date(Date.UTC(2026, 8, 2, 21, 4, 5)));
  eq(stamp, "20260903000405", "EAT is UTC+3, and rolls the date over");
  eq(daraja.password("174379", "pk", stamp), Buffer.from("174379pk20260903000405").toString("base64"), "password");
});

/* ================= STK push ================= */

await check("a good order pushes, stores pending, and returns no Daraja payload", async () => {
  const res = await push();
  eq(res.status, 200, "status");
  const body = await res.json();
  eq(Object.keys(body).sort(), ["checkoutRequestId", "reference", "total"], "response keys");
  eq(body.total, 1300, "total re-priced from the catalogue");
  const stored = await record();
  eq(stored.status, "pending", "stored status");
  eq(stored.amount, 1300, "stored amount");
  eq(stored.items, [{ slug: "crew-tee", qty: 2, name: "Crew tee", unitPrice: 650 }], "stored items, with the name and unit price the catalogue gave");
});

await check("AN STK PROMPT IS NOT A PAYMENT — nothing is marked paid on a push", async () => {
  await push();
  const stored = await record();
  if (stored.status === "paid") throw new Error("the push marked the order paid");
  eq(stored.status, "pending", "status after a successful push");
  eq(stored.receipt, undefined, "no receipt exists yet");
});

await check("a client-supplied price is ignored", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 2, price: 1 }], total: 1 });
  eq((await res.json()).total, 1300, "total");
  eq(pushes[0].Amount, 1300, "amount sent to Daraja");
});

await check("the amount sent to Daraja is an integer, and the phone is normalised", async () => {
  await push({ ...ORDER, phone: "0712 345 678" });
  if (!Number.isInteger(pushes[0].Amount)) throw new Error(`amount not an integer: ${pushes[0].Amount}`);
  eq(pushes[0].PhoneNumber, "254712345678", "msisdn");
  eq(pushes[0].PartyA, "254712345678", "PartyA");
});

await check("the callback URL is the configured origin plus the secret path", async () => {
  await push();
  eq(pushes[0].CallBackURL, `${ORIGIN}/api/mpesa/callback/${TOKEN_PATH}`, "CallBackURL");
});

await check("a sold-out product is refused by name, and nothing is pushed", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "faith-hoodie", qty: 1 }] });
  eq(res.status, 409, "status");
  has((await res.json()).message, "Faith hoodie is sold out", "names the product");
  eq(pushes.length, 0, "no push was attempted");
});

/* CLAUDE.md: errors carry a phone number. The number is read from site.json
   here as it is in _site.js, so a changed number changes both, and a message
   that stops carrying it fails whatever the number is. */
await check("EVERY ORDER-LEVEL ERROR CARRIES THE PHONE NUMBER FROM site.json", async () => {
  const phone = globalThis.__site.contact.phone;
  if (!phone) throw new Error("site.json contact.phone is empty — nothing to assert against");
  const messages = [];
  messages.push((await (await push({ ...ORDER, items: [{ slug: "faith-hoodie", qty: 1 }] })).json()).message);
  messages.push((await (await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 7 }] })).json()).message);
  messages.push((await (await push({ ...ORDER, items: [{ slug: "not-a-product", qty: 1 }] })).json()).message);
  messages.push((await (await rawPushBody("{{{")).json()).message);
  darajaMode = "token_down";
  messages.push((await (await push()).json()).message);
  darajaMode = "push_refused";
  messages.push((await (await push()).json()).message);
  for (const message of messages) has(message, phone, "the message");
  for (const message of messages) lacks(message, "Message us", "the old route to /contact in place of a number");
});

await check("a field-level correction names the field and not the phone", async () => {
  const message = (await (await push({ ...ORDER, area: "" })).json()).message;
  lacks(message, globalThis.__site.contact.phone, "the area message");
});

await check("a quantity above stock is refused with the real figure", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 7 }] });
  eq(res.status, 409, "status");
  has((await res.json()).message, "only 6 of the Crew tee", "names product and figure");
});

await check("Daraja refusing the push in a 200 body is still a refusal", async () => {
  darajaMode = "push_refused";
  const res = await push();
  eq(res.status, 422, "status");
  const text = await res.text();
  has(text, "could not be sent to that number", "explains");
  lacks(text, "PASSKEY_LEAK", "the upstream detail");
  const stored = await record();
  eq(stored, null, "no pending record was indexed for a refused push");
});

await check("a push that never left is recorded as failed, not left pending forever", async () => {
  darajaMode = "push_refused";
  const res = await push();
  eq(res.status, 422, "status");
  const refs = [...kv.store.keys()].filter((k) => k.startsWith("ref:"));
  eq(refs.length, 1, "one reference record");
  const stored = JSON.parse(kv.store.get(refs[0]));
  eq(stored.status, "failed", "the order that never pushed is closed");
});

await check("a Daraja HTTP error reads as unavailable and leaks nothing", async () => {
  darajaMode = "push_http_error";
  const res = await push();
  eq(res.status, 503, "status");
  lacks(await res.text(), "PASSKEY_LEAK", "the upstream detail");
});

await check("an unreachable Daraja reads as unavailable, not declined", async () => {
  darajaMode = "push_unreachable";
  const res = await push();
  eq(res.status, 503, "status");
  const text = await res.text();
  has(text, "Nothing has been charged", "states what did not happen");
  lacks(text, "did not go through", "never claims the payment was refused");
});

await check("a missing shortcode is our failure, and reads as unavailable", async () => {
  const env = baseEnv();
  delete env.MPESA_SHORTCODE;
  const res = await push(ORDER, env);
  eq(res.status, 503, "status");
  has(await res.text(), "not responding right now", "unavailable, not declined");
});

await check("a 200 with no CheckoutRequestID is not treated as a success", async () => {
  darajaMode = "push_no_id";
  const res = await push();
  eq(res.status, 503, "status");
});

await check("KV failing before the push means no push at all", async () => {
  kv.failWrites = true;
  const res = await push();
  eq(res.status, 503, "status");
  eq(pushes.length, 0, "nothing was pushed with nowhere to record it");
});

await check("the order is written under its reference before the push goes out", async () => {
  const res = await push();
  const { reference } = await res.json();
  const early = await kv.get(`ref:${reference}`, "json");
  if (!early) throw new Error("no ref: record was written");
  eq(early.amount, 1300, "the reference record carries the computed amount");
});

/* ================= the request itself — _order.js =================
 *
 * readOrder() is the shared money-path validation: it decides what an order is
 * before either gateway sees a shilling of it. These cases were exercised
 * through /api/checkout by scripts/checkout-test.mjs. That endpoint and that
 * suite are retired, and stk.js is now the only caller — so this is the only
 * suite left that can see any of it. They moved rather than went.
 *
 * Every refusal below also asserts that NOTHING WAS PUSHED. The old suite could
 * not check that: a validation bug that let a bad order through to Daraja rings
 * a real phone, and the request never leaving is the property that matters here.
 */

const rawPush = (body, env = baseEnv()) =>
  stk({ request: new Request(`${ORIGIN}/api/mpesa/stk`, { method: "POST", body }), env });

/* [label, body, the message fragment it must carry]. The fragment is given
   wherever _order.js has specific wording to say — a 4xx alone would pass on a
   message that named the wrong field, and the field is what the buyer fixes. */
const bad = [
  ["not JSON at all", "{{{", null],
  ["a JSON array rather than an object", [], null],
  ["null", null, null],
  ["no items", { name: "Amina Wanjiru", phone: "0712345678" }, "There is nothing in your order yet."],
  ["an empty basket", { ...ORDER, items: [] }, "There is nothing in your order yet."],
  ["more lines than a basket holds", { ...ORDER, items: Array.from({ length: 11 }, (_, i) => ({ slug: `x${i}`, qty: 1 })) }, null],
  ["a fractional quantity", { ...ORDER, items: [{ slug: "crew-tee", qty: 1.5 }] }, null],
  ["a negative quantity", { ...ORDER, items: [{ slug: "crew-tee", qty: -3 }] }, null],
  ["a zero quantity", { ...ORDER, items: [{ slug: "crew-tee", qty: 0 }] }, null],
  ["a quantity past the cap", { ...ORDER, items: [{ slug: "crew-tee", qty: 100 }] }, null],
  ["a quantity as a string", { ...ORDER, items: [{ slug: "crew-tee", qty: "2" }] }, null],
  ["a slug that is not a string", { ...ORDER, items: [{ slug: 12, qty: 1 }] }, null],
  ["an item that is not an object", { ...ORDER, items: ["crew-tee"] }, null],
  ["no name", { items: ORDER.items, phone: "0712345678" }, "Enter the name the order is for."],
  ["a one-character name", { ...ORDER, name: "A" }, "Enter the name the order is for."],
  ["no phone", { items: ORDER.items, name: "Amina Wanjiru" }, "Enter a Kenyan phone number"],
  ["a phone that is not Kenyan", { ...ORDER, phone: "+447700900000" }, "Enter a Kenyan phone number"],
  ["a phone with too few digits", { ...ORDER, phone: "071234567" }, "Enter a Kenyan phone number"],
  ["a malformed email", { ...ORDER, email: "not-an-address" }, "That email address does not look right."],
  ["no county", { ...ORDER, county: undefined }, "Choose the county the order is going to."],
  ["a county key not in the fee table", { ...ORDER, county: "atlantis" }, "Choose the county the order is going to."],
  ["the county LABEL instead of its key", { ...ORDER, county: "Kirinyaga" }, "Choose the county the order is going to."],
  ["a county key from Object.prototype", { ...ORDER, county: "__proto__" }, "Choose the county the order is going to."],
  ["a county that is not a string", { ...ORDER, county: { key: "nairobi-cbd" } }, "Choose the county the order is going to."],
  ["no area", { ...ORDER, area: undefined }, "Enter the area or estate the order is going to."],
  ["an area that is only spaces", { ...ORDER, area: "    " }, "Enter the area or estate the order is going to."],
  ["an area past 80 characters", { ...ORDER, area: "K".repeat(81) }, "Enter the area or estate the order is going to."],
  ["an area carrying a control character", { ...ORDER, area: "Kilimani\u0007" }, "Enter the area or estate the order is going to."],
  ["no landmark", { ...ORDER, landmark: undefined }, "Enter a landmark a rider can find"],
  ["an empty landmark", { ...ORDER, landmark: "" }, "Enter a landmark a rider can find"],
  ["a landmark past 120 characters", { ...ORDER, landmark: "L".repeat(121) }, "Enter a landmark a rider can find"],
];

for (const [label, body, fragment] of bad) {
  await check(`refused before any prompt is sent: ${label}`, async () => {
    const res = typeof body === "string" ? await rawPush(body) : await push(body);
    if (res.status < 400 || res.status > 499) throw new Error(`expected a 4xx, got ${res.status}`);
    const text = await res.text();
    has(text, "message", "carries a message");
    lacks(text, "something went wrong", "never a generic apology");
    if (fragment) has(text, fragment, "says which field is wrong");
    eq(pushes.length, 0, "nothing was pushed");
    eq(kv.store.size, 0, "no order record was written");
  });
}

/* ================= delivery — the fee is the server's =================
 *
 * The county key is the only thing the browser says about delivery. Each case
 * below checks the three places the figure has to agree — the response, the
 * Amount in the request Daraja actually received, and the KV record the
 * callback is settled against — because a fee that is right in one and wrong in
 * another is a buyer charged one figure and shown another.
 */

const FEES = [
  ["nairobi-cbd", "Nairobi CBD", 0],
  ["nairobi-outside-cbd", "Nairobi (outside the CBD)", 200],
  ["kirinyaga", "Kirinyaga", 250],
  ["embu", "Embu", 150],
  ["turkana", "Turkana", 800],
];

for (const [key, label, fee] of FEES) {
  await check(`${label} is ${fee === 0 ? "free" : `KSh ${fee}`}, and the response, the push and the record agree`, async () => {
    const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }], county: key });
    eq(res.status, 200, "status");
    const body = await res.json();
    eq(body.total, 650 + fee, "total in the response");
    eq(pushes[0].Amount, 650 + fee, "Amount sent to Daraja");
    for (const copy of [await record(), await kv.get(`ref:${body.reference}`, "json")]) {
      eq(copy.subtotal, 650, "stored subtotal");
      eq(copy.delivery, { county: key, label, area: "Kilimani", landmark: "Blue gate beside the chemist", fee }, "stored delivery");
      eq(copy.amount, 650 + fee, "stored amount is subtotal + fee");
    }
  });
}

await check("the fee is one per order, not one per item", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 3 }], county: "turkana" });
  eq((await res.json()).total, 3 * 650 + 800, "total");
  eq(pushes[0].Amount, 2750, "Amount sent to Daraja");
});

await check("A CLIENT-SUPPLIED FEE, SUBTOTAL OR TOTAL IS IGNORED", async () => {
  const res = await push({
    ...ORDER,
    items: [{ slug: "crew-tee", qty: 1 }],
    county: "kirinyaga",
    fee: 0,
    deliveryFee: 0,
    delivery: { fee: 0, county: "nairobi-cbd" },
    subtotal: 1,
    total: 1,
    amount: 1,
  });
  eq(res.status, 200, "status");
  eq((await res.json()).total, 900, "total is 650 + 250, whatever the body said");
  eq(pushes[0].Amount, 900, "Amount sent to Daraja");
  const stored = await record();
  eq([stored.subtotal, stored.delivery.fee, stored.delivery.county, stored.amount], [650, 250, "kirinyaga", 900], "record");
});

await check("a free-delivery county still pushes a positive amount", async () => {
  await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }], county: "nairobi-cbd" });
  if (!(pushes[0].Amount > 0)) throw new Error(`pushed ${pushes[0].Amount}`);
});

await check("area and landmark are stored as one trimmed line", async () => {
  await push({ ...ORDER, area: "  Kahawa   Sukari\n", landmark: "\tStage\r\nby the  mosque " });
  const stored = await record();
  eq([stored.delivery.area, stored.delivery.landmark], ["Kahawa Sukari", "Stage by the mosque"], "cleaned");
});

await check("markup in the area is stored as text, not stripped or run", async () => {
  /* Escaping happens where it is rendered — textContent in the cart, Astro on
     the server side — so storing it verbatim is correct. What must hold is that
     it is accepted as the string it is and reaches nothing as markup here. */
  const res = await push({ ...ORDER, area: "<img src=x onerror=alert(1)>" });
  eq(res.status, 200, "status");
  eq((await record()).delivery.area, "<img src=x onerror=alert(1)>", "stored verbatim");
  lacks(JSON.stringify(await res.json()), "<img", "the response does not echo it");
});

await check("every county in site.json is orderable, with its own fee", async () => {
  const zones = globalThis.__site.delivery.zones;
  eq(zones.length, 48, "47 counties, Nairobi split in two");
  for (const zone of zones) {
    pushes = [];
    const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }], county: zone.key });
    if (res.status !== 200) throw new Error(`${zone.key} refused with ${res.status}`);
    eq(pushes[0].Amount, 650 + zone.cost, `${zone.key} amount`);
  }
});

await check("a slug not in the catalogue is refused, never silently skipped", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }, { slug: "not-a-product", qty: 1 }] });
  eq(res.status, 422, "status");
  has((await res.json()).message, "no longer available", "message");
  eq(pushes.length, 0, "nothing was pushed for a partly unknown order");
});

await check("A PRODUCT REMOVED FROM THE CATALOGUE IS REFUSED WITH THE PHONE NUMBER, AND NOTHING IS PUSHED", async () => {
  /* tee-chest-logo was taken out of products.json. A cart still holding it in a
     buyer's localStorage, or an old tab, posts it. The fixture catalogue above
     never contained it, which is the same position the real one is now in. */
  const res = await push({ ...ORDER, items: [{ slug: "tee-chest-logo", qty: 1 }] });
  eq(res.status, 422, "status");
  const { message } = await res.json();
  has(message, "no longer available", "says what happened");
  has(message, "remove it", "says how to fix it");
  has(message, globalThis.__site.contact.phone, "carries the phone number");
  eq(pushes.length, 0, "nothing was pushed");
});

/* The 01 range is the half of Kenyan mobile numbering that 07 testing misses
   entirely: it normalises to 2541, not 2547, and a regex that only ever saw an
   07 number would pass while refusing every Airtel and Telkom line on the site. */
await check("every phone shape a buyer types normalises to the right msisdn", async () => {
  for (const [typed, expected] of [
    ["0712345678", "254712345678"],
    ["0112345678", "254112345678"],
    ["+254712345678", "254712345678"],
    ["254112345678", "254112345678"],
    ["0712 345 678", "254712345678"],
    ["0712-345-678", "254712345678"],
  ]) {
    const res = await push({ ...ORDER, phone: typed });
    if (res.status !== 200) throw new Error(`${typed} was refused with ${res.status}`);
    eq(pushes[pushes.length - 1].PhoneNumber, expected, `${typed} normalised`);
  }
});

await check("a blank email is accepted, and a real one is stored with the order", async () => {
  eq((await push({ ...ORDER, email: "   " })).status, 200, "blank accepted");
  eq((await record()).email, null, "blank stored as absent, not as whitespace");
  await push({ ...ORDER, email: "a@b.co" });
  eq((await record()).email, "a@b.co", "email stored");
});

await check("a quantity exactly at stock is accepted", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 6 }] });
  eq(res.status, 200, "status");
  eq((await res.json()).total, 3900, "total");
});

/* Both quantities sit inside stock, so the stock rule cannot fire and the
   duplicate rule is the only thing that can refuse this. Two lines of 6 would
   have been caught by the stock check instead, proving nothing about duplicates. */
await check("the same slug twice is refused rather than summed past the cap", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 2 }, { slug: "crew-tee", qty: 2 }] });
  eq(res.status, 400, "status");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("a repeated slug cannot be used to exceed stock in total", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 4 }, { slug: "crew-tee", qty: 4 }] });
  if (res.status === 200) throw new Error("8 of a 6-stock product were accepted across two lines");
  eq(res.status, 400, "status");
});

await check("two references in a row differ", async () => {
  const a = (await (await push()).json()).reference;
  const b = (await (await push()).json()).reference;
  if (a === b) throw new Error(`reference repeated: ${a}`);
  if (!/^MA-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(a)) throw new Error(`reference shape: ${a}`);
});

await check("a GET on the push endpoint is refused", async () => {
  const res = await stk({
    request: new Request(`${ORIGIN}/api/mpesa/stk`, { method: "GET" }),
    env: baseEnv(),
  });
  eq(res.status, 405, "status");
  eq(res.headers.get("Allow"), "POST", "Allow header");
});

await check("push responses are never cached", async () => {
  const res = await push();
  eq(res.headers.get("Cache-Control"), "no-store", "Cache-Control");
  eq(res.headers.get("X-Content-Type-Options"), "nosniff", "nosniff");
});

/* ================= sizes — checked against the product's own list =================
   The size is chosen on the product page and rides on the item. The cart sends an
   empty colour for a product that has none. */

const sized = (...items) => ({ ...ORDER, items: items.map((item) => ({ slug: "sized-tee", qty: 1, colour: "", ...item })) });

const refusedSize = async (body) => {
  const res = await push(body);
  eq(res.status, 400, "status");
  const answer = await res.json();
  eq(answer.field, "items", "named on the order");
  has(answer.message, "Choose a size for the Sized tee", "says what to do");
  eq(pushes.length, 0, "nothing was pushed");
  eq(kv.store.size, 0, "no order record was written");
};

for (const [label, item] of [
  ["missing", {}],
  ["empty", { size: "" }],
  ["unknown", { size: "XXL" }],
  ["in the wrong case", { size: "m" }],
  ["not a string", { size: 1 }],
  ["given as an object", { size: { label: "M" } }],
]) {
  await check(`A SIZED PRODUCT WITHOUT A VALID SIZE IS REFUSED: the size is ${label}`, () => refusedSize(sized(item)));
}

await check("THE OLD PAYLOAD SHAPE IS NOT ACCEPTED: a size posted as size-<slug> is not read", () =>
  refusedSize({ ...ORDER, items: [{ slug: "sized-tee", qty: 1 }], "size-sized-tee": "M" }));

await check("a valid size is pushed at the catalogue price and stored on the record, with no colour key", async () => {
  const res = await push(sized({ size: "L", qty: 2, price: 1 }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1800, "2 x 900, Nairobi CBD is free, the client's price is not read");
  eq((await record()).items, [{ slug: "sized-tee", qty: 2, size: "L", name: "Sized tee", unitPrice: 900 }], "record items");
});

await check("TWO SIZES OF ONE PRODUCT ARE TWO LINES, each carrying its own size", async () => {
  const res = await push(sized({ size: "M" }, { size: "L", qty: 2 }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 2700, "3 x 900");
  eq((await record()).items, [
    { slug: "sized-tee", qty: 1, size: "M", name: "Sized tee", unitPrice: 900 },
    { slug: "sized-tee", qty: 2, size: "L", name: "Sized tee", unitPrice: 900 },
  ], "two lines");
});

await check("the same size twice is refused, as a repeated colour line is", async () => {
  const res = await push(sized({ size: "M" }, { size: "M" }));
  eq(res.status, 400, "status");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("STOCK IS SUMMED ACROSS SIZES: 3 of M and 2 of L against stock 4 are refused, though each alone would pass", async () => {
  const res = await push(sized({ size: "M", qty: 3 }, { size: "L", qty: 2 }));
  eq(res.status, 409, "status");
  has((await res.json()).message, "only 4 of the Sized tee left", "the figure");
  eq(pushes.length, 0, "nothing was pushed");
  eq(kv.store.size, 0, "no order record was written");
  eq((await push(sized({ size: "M", qty: 2 }, { size: "L", qty: 2 }))).status, 200, "4 across the two sizes is accepted");
});

await check("A COLOUR SENT FOR A PRODUCT WITH NO COLOURS IS REFUSED", async () => {
  for (const colour of ["Black", " ", 0, false]) {
    eq((await push(sized({ size: "M", colour }))).status, 400, `colour ${JSON.stringify(colour)}`);
  }
  eq(pushes.length, 0, "nothing was pushed");
});

await check("a sized line and an unsized line in one order: only the sized one carries a size", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }, { slug: "sized-tee", qty: 1, colour: "", size: "M" }] });
  eq(res.status, 200, "status");
  eq((await record()).items, [{ slug: "crew-tee", qty: 1, name: "Crew tee", unitPrice: 650 }, { slug: "sized-tee", qty: 1, size: "M", name: "Sized tee", unitPrice: 900 }], "record items");
});

/* ================= sold out — the client cannot get one through =================
   The cart never offers a sold-out product, but storage and the request are the
   buyer's to edit. These are the hand-edited cart and the direct call. */

await check("A SOLD-OUT PRODUCT FROM A HAND-EDITED CART IS REFUSED, WHATEVER ELSE IS IN IT", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 1 }, { slug: "faith-hoodie", qty: 1 }] });
  eq(res.status, 409, "status");
  has((await res.json()).message, "Faith hoodie is sold out", "names the product");
  eq(pushes.length, 0, "nothing was pushed");
  eq(kv.store.size, 0, "no order record was written");
});

await check("a sold-out product with a client-supplied price or stock is still refused", async () => {
  const res = await push({ ...ORDER, items: [{ slug: "faith-hoodie", qty: 1, price: 1, stock: 99 }] });
  eq(res.status, 409, "status");
  eq(pushes.length, 0, "nothing was pushed");
});

/* ================= the callback ================= */

await check("a wrong path token is a 404 that admits nothing", async () => {
  await push();
  const res = await hit(callbackBody(), { token: "wrong-token" });
  eq(res.status, 404, "status");
  eq((await record()).status, "pending", "order untouched");
});

await check("a right token from a wrong IP is refused", async () => {
  await push();
  const res = await hit(callbackBody(), { ip: "203.0.113.9" });
  eq(res.status, 404, "status");
  eq((await record()).status, "pending", "order untouched");
});

await check("an empty allowlist FAILS CLOSED rather than accepting everyone", async () => {
  await push();
  const env = baseEnv();
  env.MPESA_CALLBACK_IPS = "";
  const res = await hit(callbackBody(), { env, ip: SAFARICOM_IP });
  eq(res.status, 404, "status");
  eq((await record()).status, "pending", "order untouched");
});

await check("a GET on the callback is a 404, not a hint", async () => {
  const res = await hit(undefined, { method: "GET" });
  eq(res.status, 404, "status");
});

await check("a successful callback settles the order paid, with the receipt", async () => {
  await push();
  const res = await hit(callbackBody());
  eq(res.status, 200, "status");
  eq((await res.json()).ResultCode, 0, "acknowledged");
  const stored = await record();
  eq(stored.status, "paid", "status");
  eq(stored.receipt, "RGX1A2B3C4", "receipt");
  eq(stored.via, "callback", "settled by the callback");
});

/* A product removed from the catalogue after an order was pushed for it. settle()
   and markSold() work from the slug and quantity stored on the order and never
   look the product up, so the order must still settle, still be counted against
   stock, and still report its recorded amounts. */
await check("AN ORDER FOR A SLUG THAT HAS LEFT THE CATALOGUE STILL SETTLES, IS COUNTED, AND READS AS RECORDED", async () => {
  const body = await (await push()).json();
  const stored = await record();
  stored.items = [{ slug: "retired-tee", qty: 1 }];
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  await kv.put(`ref:${stored.reference}`, JSON.stringify(stored));

  const res = await hit(callbackBody());
  eq(res.status, 200, "callback acknowledged");
  eq((await record()).status, "paid", "settled paid");
  eq((await kv.get(`ref:${stored.reference}`, "json")).status, "paid", "the reference copy too");
  eq(await kv.get(`sold:retired-tee:${stored.reference}`), "1", "the sale is still counted");

  const out = await (await askStatus(body)).json();
  eq(out.status, "paid", "reported status");
  eq(out.breakdown.total, `KSh ${stored.amount.toLocaleString("en-KE")}`, "total as recorded");
});

/* The record lives under two keys and /api/track only ever sees one of them.
   Settling the CheckoutRequestID copy alone leaves a buyer who has paid reading
   "payment not confirmed" on the tracking page until the record expires. */
await check("SETTLING WRITES THE ref: COPY TOO — the one /api/track reads", async () => {
  const { reference } = await (await push()).json();
  await hit(callbackBody());
  const byReference = await kv.get(`ref:${reference}`, "json");
  eq(byReference.status, "paid", "the reference copy is settled");
  eq(byReference.receipt, "RGX1A2B3C4", "and carries the same receipt");
  eq(byReference.reference, reference, "under its own reference");
});

await check("a failed callback settles the ref: copy as well", async () => {
  const { reference } = await (await push()).json();
  await hit(callbackBody({ code: 1032 }));
  eq((await kv.get(`ref:${reference}`, "json")).status, "failed", "the reference copy is failed");
});

await check("a mismatch flags the ref: copy as well", async () => {
  const { reference } = await (await push()).json();
  await hit(callbackBody({ amount: 1 }));
  const byReference = await kv.get(`ref:${reference}`, "json");
  eq(byReference.status, "mismatch", "the reference copy is flagged");
  eq(byReference.amount, 1300, "the stored amount is not overwritten");
});

/* ============ the ordering that makes the two copies safe ============
 *
 * WHAT FOLLOWS IS THE GATE BEHIND persist()'s ORDER OF WRITES, and until these
 * checks existed that ordering was a comment.
 *
 * settle() writes ref:<reference> FIRST and the CheckoutRequestID copy second,
 * and both failures propagate. The consequence is an invariant rather than a
 * repair: THE CANONICAL RECORD CANNOT BE TERMINAL UNLESS THE BUYER'S COPY WAS
 * WRITTEN TERMINAL FIRST. That is the whole reason the `already` path is allowed
 * to change nothing — it is unreachable with a stale mirror, so there is no
 * mirror to re-write there.
 *
 * Written the other way round the same failure would be permanent: the canonical
 * copy would go terminal, the retry would find it, return `already`, and never
 * come back for the reference copy. A buyer who had paid would read `pending`
 * for the full seven-day TTL. Nothing would have thrown, nothing would be
 * logged, and both records would be well-formed.
 *
 * So the failure injected here is not KV falling over — that case is covered
 * above and is loud. It is the quiet one: KV up, the order settling correctly,
 * and only the write the buyer reads not landing.
 *
 * A predicate that fails writes to `ref:` only would also break the push, which
 * writes that key before Daraja is called. So every case below pushes first and
 * arms the failure afterwards, which is also the real sequence: the record is
 * already on disk when the result arrives.
 */

const dropMirror = () => {
  kv.failWritesTo = (key) => key.startsWith("ref:");
};
const restoreMirror = () => {
  kv.failWritesTo = null;
};

/* The invariant itself, asserted as one thing rather than inferred from two.
   A terminal canonical record over a pending buyer's copy is the state this
   ordering exists to make unreachable, and it is worth naming in the failure. */
async function neitherAhead(reference, what) {
  const canonical = await record();
  const buyer = await kv.get(`ref:${reference}`, "json");
  if (canonical.status !== "pending" && buyer.status === "pending") {
    throw new Error(
      `${what}: the canonical record is ${canonical.status} while the copy /api/track ` +
        `reads is still pending — a buyer who has paid would be told nothing happened`
    );
  }
  return { canonical, buyer };
}

await check("A DROPPED ref: WRITE LEAVES THE CANONICAL RECORD PENDING — it does not settle alone", async () => {
  const { reference } = await (await push()).json();
  dropMirror();
  await hit(callbackBody());

  const { canonical, buyer } = await neitherAhead(reference, "after a dropped mirror write");
  eq(canonical.status, "pending", "the canonical record must not advance past the copy");
  eq(buyer.status, "pending", "the buyer's copy genuinely did not land");
});

await check("THE CALLBACK ANSWERS 500 ON THAT PATH, so Safaricom retries it", async () => {
  await push();
  dropMirror();
  const res = await hit(callbackBody());

  eq(res.status, 500, "a settle that did not complete must not be acknowledged");
  /* A 200 here is the dangerous answer, not merely the wrong one: Safaricom
     stops retrying what it sees acknowledged, and the retry is the only thing
     that finishes this order. */
  lacks(await res.text(), "ResultCode", "an acknowledgement Daraja would read as done");
});

await check("THE RETRY CONVERGES BOTH COPIES — the canonical was still pending, so settling runs again", async () => {
  const { reference } = await (await push()).json();
  dropMirror();
  await hit(callbackBody());
  restoreMirror();

  /* Safaricom resends what it did not see acknowledged. Because the canonical
     copy never left `pending`, this is a full settlement rather than the
     `already` path — which is exactly why `already` needs no repair of its own. */
  const res = await hit(callbackBody());
  eq(res.status, 200, "the retry is acknowledged");
  eq((await res.json()).ResultCode, 0, "and acknowledged as handled");

  const { canonical, buyer } = await neitherAhead(reference, "after the retry");
  eq(canonical.status, "paid", "the canonical record settled");
  eq(buyer.status, "paid", "THE RECORD /api/track READS settled with it");
  eq(buyer.receipt, "RGX1A2B3C4", "carrying the same receipt");
  eq(buyer.settledAt, canonical.settledAt, "as one write of one record, not two guesses at it");
});

/* The same failure down the other road. Only the callback path was covered
   before, and the status query is the second caller of the same settle() — the
   one that recovers an order whose callback never arrived at all. */

await check("THE STATUS QUERY NEVER REPORTS paid WHEN THE BUYER'S COPY DID NOT LAND", async () => {
  const body = await pushThenAge(120_000);
  dropMirror();
  const res = await askStatus(body);

  eq(res.status, 200, "the buyer's own poll is answered, not errored");
  /* Truthful rather than cautious: the canonical record IS still pending,
     because settle() refused to advance it. Reporting `paid` here would be the
     status query telling a buyer something its own record does not say. */
  eq((await res.json()).status, "pending", "reported status");
  const { canonical } = await neitherAhead(body.reference, "after a dropped mirror write via the query");
  eq(canonical.status, "pending", "and the record agrees with what was reported");
});

await check("the next poll converges both copies, with no callback involved", async () => {
  const body = await pushThenAge(120_000);
  dropMirror();
  await askStatus(body);
  restoreMirror();

  const res = await askStatus(body);
  eq((await res.json()).status, "paid", "reported status");
  const { canonical, buyer } = await neitherAhead(body.reference, "after the second poll");
  eq(canonical.status, "paid", "the canonical record settled");
  eq(buyer.status, "paid", "THE RECORD /api/track READS settled with it");
  eq(buyer.via, "query", "settled by the query, the callback never arrived");
});

await check("A DUPLICATE CALLBACK CHANGES NOTHING — idempotent on CheckoutRequestID", async () => {
  await push();
  await hit(callbackBody());
  const first = await record();
  const res = await hit(callbackBody({ receipt: "DIFFERENT" }));
  eq(res.status, 200, "the retry is still acknowledged");
  const second = await record();
  eq(second.settledAt, first.settledAt, "settled time unchanged");
  eq(second.receipt, "RGX1A2B3C4", "the first receipt stands");
});

await check("A FORGED AMOUNT IS NEVER PAID — it is recorded as a mismatch", async () => {
  await push();
  const res = await hit(callbackBody({ amount: 1 }));
  eq(res.status, 200, "still acknowledged");
  const stored = await record();
  eq(stored.status, "mismatch", "status");
  eq(stored.amount, 1300, "the stored amount is not overwritten");
  eq(stored.claimedAmount, 1, "what was claimed is kept for a human");
});

await check("an amount above the real one is also a mismatch, not a windfall", async () => {
  await push();
  await hit(callbackBody({ amount: 99999 }));
  eq((await record()).status, "mismatch", "status");
});

await check("the customer cancelling (1032) is a clean failure with the reason", async () => {
  await push();
  const res = await hit(callbackBody({ code: 1032 }));
  eq(res.status, 200, "acknowledged");
  const stored = await record();
  eq(stored.status, "failed", "status");
  eq(stored.resultCode, "1032", "result code kept");
  has(stored.failure, "cancelled", "reason kept");
});

for (const [code, what] of [
  [2001, "a wrong PIN"],
  [1, "insufficient balance"],
  [1037, "no response from the phone"],
]) {
  await check(`${what} (${code}) settles as failed, never as paid`, async () => {
    await push();
    await hit(callbackBody({ code }));
    const stored = await record();
    eq(stored.status, "failed", "status");
    eq(stored.resultCode, String(code), "result code");
  });
}

await check("a callback for an unknown id creates nothing", async () => {
  const res = await hit(callbackBody({ id: "ws_CO_NEVER_PUSHED" }));
  eq(res.status, 200, "acknowledged so Safaricom stops retrying");
  eq(await kv.get("ws_CO_NEVER_PUSHED", "json"), null, "no record was invented");
});

await check("an unreadable body is acknowledged rather than retried forever", async () => {
  const res = await callback({
    request: new Request(`${ORIGIN}/api/mpesa/callback/${TOKEN_PATH}`, {
      method: "POST",
      headers: { "CF-Connecting-IP": SAFARICOM_IP },
      body: "{{{not json",
    }),
    env: baseEnv(),
    params: { token: TOKEN_PATH },
  });
  eq(res.status, 200, "status");
});

await check("a body with no CheckoutRequestID is acknowledged and ignored", async () => {
  const res = await hit({ Body: { stkCallback: { ResultCode: 0 } } });
  eq(res.status, 200, "status");
});

await check("KV failing during settle returns 500 SO SAFARICOM RETRIES", async () => {
  await push();
  kv.failReads = true;
  const res = await hit(callbackBody());
  eq(res.status, 500, "the one case a retry can fix");
});

/* ================= the status query ================= */

await check("the status query needs the reference as well as the id", async () => {
  const body = await pushThenAge(0);
  const res = await askStatus({ checkoutRequestId: body.checkoutRequestId, reference: "MA-WRON-GREF" });
  eq(res.status, 404, "status");
  has((await res.json()).message, "No order was found", "same answer as no such order");
});

await check("inside the 90-second grace it reports pending without asking Daraja", async () => {
  const body = await pushThenAge(10_000);
  const res = await askStatus(body);
  eq((await res.json()).status, "pending", "status");
  eq(queries.length, 0, "Daraja was not queried while the customer is still holding the phone");
});

await check("A CALLBACK THAT NEVER ARRIVES IS RECOVERED BY THE QUERY", async () => {
  const body = await pushThenAge(120_000);
  queryReply = { ResultCode: "0", ResultDesc: "The service request is processed successfully." };
  const res = await askStatus(body);
  eq((await res.json()).status, "paid", "the payment is found");
  eq(queries.length, 1, "Daraja was queried once");
  const stored = await record();
  eq(stored.status, "paid", "settled");
  eq(stored.via, "query", "settled by the fallback");
});

await check("the query settles a failure as failed, with its reason", async () => {
  const body = await pushThenAge(120_000);
  queryReply = { ResultCode: "1032", ResultDesc: "Request cancelled by user" };
  const res = await askStatus(body);
  eq((await res.json()).status, "failed", "status");
  eq((await record()).resultCode, "1032", "result code");
});

await check("Daraja saying 'still processing' keeps the order pending", async () => {
  const body = await pushThenAge(120_000);
  darajaMode = "query_processing";
  const res = await askStatus(body);
  eq((await res.json()).status, "pending", "status");
  eq((await record()).status, "pending", "not settled either way");
});

await check("AN UNREACHABLE DARAJA DOES NOT TURN A LIVE PAYMENT INTO A FAILURE", async () => {
  const body = await pushThenAge(120_000);
  darajaMode = "query_unreachable";
  const res = await askStatus(body);
  eq((await res.json()).status, "pending", "stays pending");
  eq((await record()).status, "pending", "nothing was written");
});

await check("an order already settled is answered from KV without a query", async () => {
  const body = await pushThenAge(120_000);
  await hit(callbackBody());
  const res = await askStatus(body);
  eq((await res.json()).status, "paid", "status");
  eq(queries.length, 0, "Daraja was not asked about a settled order");
});

await check("a callback arriving after the query settled it changes nothing", async () => {
  const body = await pushThenAge(120_000);
  await askStatus(body);
  const first = await record();
  eq(first.status, "paid", "settled by query");
  await hit(callbackBody());
  const second = await record();
  eq(second.settledAt, first.settledAt, "the later callback did not re-settle it");
  eq(second.via, "query", "and did not rewrite how it settled");
});

/* The status response grew the amounts in a follow-up to phase 3, so
   /order-received can show what the order was charged rather than looking the
   fee up in today's table. What it must still never carry is everything else:
   the phone number, the receipt, where the order is going, or a claimed amount. */
await check("the status response carries the recorded amounts and nothing else", async () => {
  const body = await pushThenAge(120_000);
  await hit(callbackBody());
  const text = await (await askStatus(body)).text();
  const parsed = JSON.parse(text);
  eq(Object.keys(parsed).sort(), ["breakdown", "reference", "status"], "keys");
  eq(Object.keys(parsed.breakdown).sort(), ["fee", "subtotal", "total"], "breakdown keys");
  eq(parsed.breakdown.subtotal, "KSh 1,300", "subtotal");
  eq(parsed.breakdown.fee, "Free", "a zero fee is written as Free");
  eq(parsed.breakdown.total, "KSh 1,300", "total");
  lacks(text, "254712345678", "the phone number");
  lacks(text, "0712345678", "the phone number as typed");
  lacks(text, "RGX1A2B3C4", "the receipt");
  lacks(text, "Kilimani", "the area");
  lacks(text, "Blue gate", "the landmark");
  lacks(text, "Nairobi CBD", "the county");
});

await check("a county with a fee reports that fee and the total it was charged", async () => {
  await push({ ...ORDER, county: "kirinyaga" });
  const stored = await record();
  stored.pushedAt = Date.now() - 10_000;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  const res = await askStatus({ checkoutRequestId: "ws_CO_TEST_1", reference: stored.reference });
  const { breakdown } = await res.json();
  eq(breakdown.fee, "KSh 250", "fee");
  eq(breakdown.total, "KSh 1,550", "total");
});

/* The Greptile P1 on #16. A fee changed in site.json after an order was placed
   must not reach the screen describing that order. The stored record is edited
   to a fee the current table does not have for its county; the response has to
   follow the record, because the record is what the buyer was charged. */
await check("THE AMOUNTS ARE THE ONES RECORDED, NOT TODAY'S FEE TABLE", async () => {
  const body = await pushThenAge(10_000);
  const stored = await record();
  stored.delivery = { ...stored.delivery, fee: 450 };
  stored.amount = 1750;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  const { breakdown } = await (await askStatus(body)).json();
  eq(breakdown.fee, "KSh 450", "the fee on the record, though nairobi-cbd is free today");
  eq(breakdown.total, "KSh 1,750", "the total on the record");
});

await check("an order from before delivery fees reports its total and nothing it lacks", async () => {
  const body = await pushThenAge(10_000);
  const stored = await record();
  delete stored.delivery;
  delete stored.subtotal;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  const { breakdown } = await (await askStatus(body)).json();
  eq(breakdown, { total: "KSh 1,300" }, "breakdown");
});

/* Greptile P1 on #17. The id is a KV key from the request, and the buyer's
   copy lives in the same namespace under ref:<reference>. Asking for that key
   with its own reference must not reach the order at all — not its status,
   not its amounts, and not a Daraja query or a settle at that key. */
for (const settledFirst of [false, true]) {
  await check(`THE REFERENCE ALONE CANNOT READ AN ORDER THROUGH ITS ref: KEY (${settledFirst ? "settled" : "pending, past grace"})`, async () => {
    const body = await pushThenAge(120_000);
    if (settledFirst) await hit(callbackBody());
    const before = (await record()).status;
    const res = await askStatus({ checkoutRequestId: `ref:${body.reference}`, reference: body.reference });
    const text = await res.text();
    eq(res.status, 404, "status");
    has(text, "No order was found", "the same answer as no such order");
    lacks(text, "breakdown", "the breakdown key");
    lacks(text, "1,300", "the total");
    eq(queries.length, 0, "Daraja was not queried");
    eq((await record()).status, before, "the order was not touched");
    eq((await kv.get(`ref:${body.reference}`, "json")).status, before, "nor its ref: copy");
  });
}

await check("a wrong reference gets no amounts", async () => {
  const body = await pushThenAge(10_000);
  const res = await askStatus({ checkoutRequestId: body.checkoutRequestId, reference: "MA-WRON-GREF" });
  const text = await res.text();
  eq(res.status, 404, "status");
  lacks(text, "breakdown", "the breakdown key");
  lacks(text, "1,300", "the total");
});

/* ================= promo codes =================
 *
 * The code decides the discount; the browser decides nothing. Every figure is
 * written into the case name, so a failure reads as arithmetic rather than as an
 * unexplained "expected 1080". `_promo.js` is loaded INSIDE each case, not at the
 * top of the file, so that when it is missing every case fails on its own
 * instead of the whole file dying before the first one runs.
 *
 * USE IS COUNTED AS MARKER KEYS, promo-use:<CODE>:<reference>, one per paid
 * order. There is no counter on the record to assert against; the cases count
 * keys. The concurrency cases turn kv.yieldOps on, so two requests interleave
 * their reads and writes the way two isolates do. */

const FAR = "2099-12-31T23:59:59+03:00";
const PAST = "2020-01-01T00:00:00+03:00";
const loadPromo = () => load("_promo.js");

const promoRecord = (over = {}) => ({
  percent: 10,
  endsAt: FAR,
  maxUses: null,
  oncePerPhone: false,
  active: true,
  channel: "test",
  ...over,
});
const seedPromo = (code, over) => kv.put(`promo:${code}`, JSON.stringify(promoRecord(over)));
const markers = (code) => [...kv.store.keys()].filter((k) => k.startsWith(`promo-use:${code}:`));
const seedMarkers = async (code, n) => {
  for (let i = 0; i < n; i++) await kv.put(`promo-use:${code}:MA-SEED-${i}`, `MA-SEED-${i}`);
};
const tee = (extra = {}, slug = "tee-1200", qty = 1) => ({ ...ORDER, items: [{ slug, qty }], ...extra });

/* A pushed promo order aged past the callback grace, so the status query will
   ask Daraja. */
const pushPromoThenAge = async (body) => {
  const res = await push(body);
  const out = await res.json();
  const stored = await record();
  stored.pushedAt = Date.now() - 120_000;
  stored.createdAt = stored.pushedAt;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  return out;
};

await check("1. no code: items 1,200 + Nairobi CBD delivery 0 = 1,200 to Daraja as before, and the record keeps one shape", async () => {
  const res = await push(tee({ county: "nairobi-cbd" }));
  eq(pushes[0].Amount, 1200, "amount to Daraja, nothing taken off");
  eq((await res.json()).total, 1200, "total returned");
  const stored = await record();
  eq(
    [stored.promoCode, stored.promoPercent, stored.discountKsh, stored.itemsSubtotal],
    [null, null, 0, 1200],
    "promoCode, promoPercent, discountKsh, itemsSubtotal"
  );
  /* The same order with the field present but empty. */
  resetAll();
  await push(tee({ promo: "" }));
  eq(pushes[0].Amount, 1200, "an empty code is no code");
  await push(tee({ promo: "   " }));
  eq(pushes[1].Amount, 1200, "a blank code is no code");
  await push(tee({ promo: null }));
  eq(pushes[2].Amount, 1200, "a null code is no code");
});

await check("2. valid 10% on KSh 1,200: discount 120, items 1,080", async () => {
  await seedPromo("ALEX10");
  const res = await push(tee({ promo: "ALEX10" }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1080, "amount to Daraja");
  eq((await res.json()).total, 1080, "total returned");
  const stored = await record();
  eq(
    [stored.promoCode, stored.promoPercent, stored.discountKsh, stored.itemsSubtotal, stored.subtotal, stored.amount],
    ["ALEX10", 10, 120, 1200, 1200, 1080],
    "recorded"
  );
});

await check("3. rounding: KSh 1,399 at 10% is 139.9, so discount 139 (floor), items 1,260", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }, "tee-1399"));
  eq(pushes[0].Amount, 1260, "amount to Daraja");
  eq((await record()).discountKsh, 139, "discount");
});

await check("4. delivery is not discounted: items 1,200 + Kirinyaga 250, 10% off the items = 1,080 + 250 = 1,330", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10", county: "kirinyaga" }));
  eq(pushes[0].Amount, 1330, "amount to Daraja");
  const stored = await record();
  eq([stored.delivery.fee, stored.discountKsh, stored.amount], [250, 120, 1330], "fee, discount, amount");
});

await check("5. a client-sent amount, discount or percent beside a valid code is ignored: still 1,080", async () => {
  await seedPromo("ALEX10");
  const res = await push(tee({ promo: "ALEX10", amount: 1, discount: 999, percent: 99, discountKsh: 999, total: 1 }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1080, "amount to Daraja");
  const stored = await record();
  eq([stored.promoPercent, stored.discountKsh], [10, 120], "recorded percent and discount");
});

await check('6. " alex10 " resolves to ALEX10: trimmed and upper-cased, recorded as ALEX10', async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: " alex10 " }));
  eq(pushes[0].Amount, 1080, "amount to Daraja");
  eq((await record()).promoCode, "ALEX10", "recorded code");
});

await check('7. "AL EX!", 40 characters, a number and an object are rejected with the one body; none is "no code"', async () => {
  await seedPromo("ALEX10");
  const reference = await (await push(tee({ promo: "NOSUCH" }))).text();
  for (const bad of ["AL EX!", "A".repeat(40), "AB", "ALEX10;", 12345, { code: "ALEX10" }, ["ALEX10"], "ß".repeat(3)]) {
    const res = await push(tee({ promo: bad }));
    eq(res.status, 400, `status for ${JSON.stringify(bad)}`);
    eq(await res.text(), reference, `body for ${JSON.stringify(bad)}`);
  }
  eq(pushes.length, 0, "nothing was pushed");
});

await check("8. unknown, expired, not-yet-started, inactive, over-cap (2 markers, maxUses 2) and used-by-this-phone: one 400 body, no STK request, nothing recorded", async () => {
  const { phoneKey } = await loadPromo();
  await seedPromo("EXPIRED", { endsAt: PAST });
  await seedPromo("SOON", { startsAt: FAR });
  await seedPromo("OFF", { active: false });
  await seedPromo("FULL", { maxUses: 2 });
  await seedMarkers("FULL", 2);
  await seedPromo("ONCE", { oncePerPhone: true });
  await kv.put(`promo-phone:ONCE:${await phoneKey("254712345678")}`, "MA-OLD");

  const unknown = await push(tee({ promo: "NOSUCH" }));
  eq(unknown.status, 400, "unknown status");
  const body = await unknown.text();
  const message = JSON.parse(body).message;
  has(message, globalThis.__site.contact.phone, "the message carries the phone number");
  has(message, "Nothing has been charged", "says what happened to the money");

  for (const code of ["EXPIRED", "SOON", "OFF", "FULL", "ONCE"]) {
    const res = await push(tee({ promo: code }));
    eq(res.status, 400, `${code} status`);
    eq(await res.text(), body, `${code} body is the unknown-code body`);
  }
  eq(pushes.length, 0, "no STK request was sent");
  const orders = [...kv.store.keys()].filter((k) => k.startsWith("ref:") || k.startsWith("ws_"));
  eq(orders, [], "no order was recorded");
});

await check("9. a record with percent 0, 16, 150, 5.5 or '10', a bad date, a bad cap or active as a string behaves as unknown", async () => {
  const reference = await (await push(tee({ promo: "NOSUCH" }))).text();
  const broken = [
    { percent: 0 },
    { percent: 16 },
    { percent: 150 },
    { percent: 5.5 },
    { percent: "10" },
    { percent: -10 },
    { endsAt: "2099-12-31T23:59:59" },
    { endsAt: "2099-12-31" },
    { endsAt: "tomorrow" },
    { endsAt: undefined },
    { startsAt: "2020-01-01T00:00:00" },
    { maxUses: 0 },
    { maxUses: 1.5 },
    { maxUses: -1 },
    { active: "true" },
    { oncePerPhone: "true" },
  ];
  for (const [i, over] of broken.entries()) {
    await seedPromo("BROKEN", over);
    const res = await push(tee({ promo: "BROKEN" }));
    eq(res.status, 400, `status for ${JSON.stringify(over)} (#${i})`);
    eq(await res.text(), reference, `body for ${JSON.stringify(over)} (#${i})`);
  }
  eq(pushes.length, 0, "nothing was pushed");
  /* And 15 is the edge that IS allowed. */
  await seedPromo("EDGE15", { percent: 15 });
  await push(tee({ promo: "EDGE15" }));
  eq(pushes[0].Amount, 1020, "15% of 1,200 is 180, items 1,020");
});

await check("9b. maxUses of 0, 1001 and '5' make the record invalid; 1 and 1000 are the allowed edges", async () => {
  const reference = await (await push(tee({ promo: "NOSUCH" }))).text();
  for (const bad of [0, 1001, "5", 100000]) {
    await seedPromo("CAPPED", { maxUses: bad });
    const res = await push(tee({ promo: "CAPPED" }));
    eq(res.status, 400, `status for maxUses ${JSON.stringify(bad)}`);
    eq(await res.text(), reference, `body for maxUses ${JSON.stringify(bad)}`);
  }
  eq(pushes.length, 0, "nothing was pushed");
  for (const good of [1, 1000]) {
    await seedPromo("CAPPED", { maxUses: good });
    eq((await push(tee({ promo: "CAPPED" }))).status, 200, `maxUses ${good}`);
  }
});

await check("10. the discount is clamped so a KSh 1 items total cannot reach zero", async () => {
  const { discountFor } = await loadPromo();
  eq(discountFor(1, { percent: 100 }), 0, "1 at 100%");
  eq(discountFor(2, { percent: 100 }), 1, "2 at 100%");
  eq(discountFor(1, { percent: 15 }), 0, "1 at 15%: a percent code that rounds to nothing is not refused, as before");
  eq(discountFor(0, { percent: 10 }), 0, "nothing to discount");
  eq(discountFor(1200, { percent: 10 }), 120, "1,200 at 10%");
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }, "one-bob"));
  eq(pushes[0].Amount, 1, "the amount sent to Daraja");
  eq((await record()).discountKsh, 0, "discount");
});

await check("11. a KSh 10 item with a 10% code: discount 1, items 9", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }, "ten-bob"));
  eq(pushes[0].Amount, 9, "the live-test amount");
  eq((await record()).discountKsh, 1, "discount");
});

await check("12. an STK push that is never completed leaves no marker; a cancelled prompt and a forged undiscounted success leave none either", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  eq((await record()).promoCode, "ALEX10", "the code is on the order");
  eq(markers("ALEX10").length, 0, "markers after the push");
  await hit(callbackBody({ code: 1032 }));
  eq(markers("ALEX10").length, 0, "markers after a cancelled prompt");
  resetAll();
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  await hit(callbackBody({ amount: 1200 }));
  eq((await record()).status, "mismatch", "a callback for the undiscounted amount is a mismatch");
  eq(markers("ALEX10").length, 0, "markers after a mismatch");
});

await check("13a. a paid callback leaves one marker named for the order, and the same callback replayed leaves it at one", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  await hit(callbackBody({ amount: 1080 }));
  const stored = await record();
  eq(stored.status, "paid", "status");
  eq(markers("ALEX10"), [`promo-use:ALEX10:${stored.reference}`], "the marker");
  eq(await kv.get(`promo-use:ALEX10:${stored.reference}`), stored.reference, "its value is the reference");
  await hit(callbackBody({ amount: 1080 }));
  await hit(callbackBody({ amount: 1080 }));
  eq(markers("ALEX10").length, 1, "markers after two replays");
});

await check("13b. a callback and then a status query for one order leave one marker", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  await hit(callbackBody({ amount: 1080 }));
  await askStatus(body);
  eq(markers("ALEX10").length, 1, "markers");
});

await check("13c. a status query and then a callback for one order leave one marker", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  await askStatus(body);
  eq((await record()).status, "paid", "settled by the query");
  eq(markers("ALEX10").length, 1, "markers after the query");
  await hit(callbackBody({ amount: 1080 }));
  eq(markers("ALEX10").length, 1, "markers after the callback");
});

await check("13d. a failed marker write leaves the order pending; the retry pays it and leaves one marker", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  kv.failWritesTo = (key) => key.startsWith("promo-use:");
  const first = await hit(callbackBody({ amount: 1080 }));
  eq(first.status, 500, "the callback is not acknowledged, so Safaricom retries");
  eq((await record()).status, "pending", "the order is not marked paid without its marker");
  eq(markers("ALEX10").length, 0, "no marker");
  kv.failWritesTo = null;
  eq((await hit(callbackBody({ amount: 1080 }))).status, 200, "the retry");
  eq((await record()).status, "paid", "paid on the retry");
  eq(markers("ALEX10").length, 1, "markers after the retry");
});

await check("13e. a failed paid write after the marker is written is recovered by the retry, still one marker", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  /* persist() writes the buyer's ref: copy first; failing it fails the paid
     write, after the marker has landed. */
  kv.failWritesTo = (key) => key.startsWith("ref:");
  const first = await hit(callbackBody({ amount: 1080 }));
  eq(first.status, 500, "not acknowledged");
  eq(markers("ALEX10").length, 1, "the marker landed before the paid write");
  eq((await record()).status, "pending", "and the order is still pending");
  kv.failWritesTo = null;
  eq((await hit(callbackBody({ amount: 1080 }))).status, 200, "the retry");
  eq((await record()).status, "paid", "paid on the retry");
  eq(markers("ALEX10").length, 1, "still one marker");
});

await check("13g. two DIFFERENT orders on one code settled together, KV yielding between operations, leave exactly 2 markers", async () => {
  await seedPromo("ALEX10");
  checkoutIds = ["ws_CO_A", "ws_CO_B"];
  const a = await (await push(tee({ promo: "ALEX10" }))).json();
  const b = await (await push(tee({ promo: "ALEX10", phone: "0722345678" }))).json();
  kv.yieldOps = true;
  await Promise.all([hit(callbackBody({ id: "ws_CO_A", amount: 1080 })), hit(callbackBody({ id: "ws_CO_B", amount: 1080 }))]);
  kv.yieldOps = false;
  eq((await kv.get("ws_CO_A", "json")).status, "paid", "order A");
  eq((await kv.get("ws_CO_B", "json")).status, "paid", "order B");
  eq(markers("ALEX10").sort(), [`promo-use:ALEX10:${a.reference}`, `promo-use:ALEX10:${b.reference}`].sort(), "one marker each");
});

await check("13h. a callback and a status query overlapping for ONE order leave 1 marker", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  kv.yieldOps = true;
  await Promise.all([hit(callbackBody({ amount: 1080 })), askStatus(body)]);
  kv.yieldOps = false;
  eq((await record()).status, "paid", "paid");
  eq(markers("ALEX10").length, 1, "markers");
});

await check("13i. an order paid after the cap was reached is still honoured: the cap is judged at push time only", async () => {
  await seedPromo("LAST1", { maxUses: 1 });
  await push(tee({ promo: "LAST1" }));
  await seedMarkers("LAST1", 1);
  await hit(callbackBody({ amount: 1080 }));
  eq((await record()).status, "paid", "still paid");
  eq(markers("LAST1").length, 2, "overshoots by the order in flight");
});

await check("14. oncePerPhone: a second order from the same phone is refused, a different phone is accepted", async () => {
  await seedPromo("TEAM15-TEST", { oncePerPhone: true, percent: 15, maxUses: 20 });
  const first = await push(tee({ promo: "TEAM15-TEST" }));
  eq(first.status, 200, "first order");
  eq(pushes[0].Amount, 1020, "15% off 1,200");
  eq((await record()).promoOncePerPhone, true, "recorded on the order, so settle() never reads the promo record");
  await hit(callbackBody({ amount: 1020 }));
  eq(markers("TEAM15-TEST").length, 1, "counted at payment");

  const same = await push(tee({ promo: "TEAM15-TEST", phone: "0712 345 678" }));
  eq(same.status, 400, "the same phone, typed differently");
  eq(pushes.length, 1, "no second STK request");

  const other = await push(tee({ promo: "TEAM15-TEST", phone: "0722345678" }));
  eq(other.status, 200, "a different phone");
  eq(pushes.length, 2, "its STK request was sent");
});

await check("14b. oncePerPhone is not spent by a push that was never paid", async () => {
  await seedPromo("TEAM15-TEST", { oncePerPhone: true, percent: 15 });
  eq((await push(tee({ promo: "TEAM15-TEST" }))).status, 200, "first push");
  eq((await push(tee({ promo: "TEAM15-TEST" }))).status, 200, "the same phone again, unpaid");
  eq(pushes.map((p) => p.Amount), [1020, 1020], "both at the discounted figure: 15% off 1,200");
});

/* What an order that used a code looks like in KV, as the push writes it now and as
   it was written before this change. Both carry the figures; neither may reach a
   browser. */
const LEGACY_FIELDS = { promoPercent: 10, discountKsh: 120, itemsSubtotal: 1200 };
const NO_FIGURES = /discount|amountOff|percent|promoAmountOff|itemsSubtotal/i;

await check("15. the status endpoint returns the code as recorded after the record is edited and after it is deleted, and never what it took off", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  const ask = async () => (await (await askStatus(body)).json()).breakdown;

  eq(Object.keys(await ask()).sort(), ["fee", "promoCode", "subtotal", "total"], "keys as placed");
  eq((await ask()).promoCode, "ALEX10", "code as placed");
  await seedPromo("ALEX10", { percent: 15 });
  eq((await ask()).promoCode, "ALEX10", "after the record was edited");
  kv.store.delete("promo:ALEX10");
  eq((await ask()).promoCode, "ALEX10", "after the record was deleted");

  /* Wrong reference: no promo fields, and nothing else either. */
  const wrong = await askStatus({ checkoutRequestId: body.checkoutRequestId, reference: "MA-WRON-GREF" });
  lacks(await wrong.text(), "ALEX10", "the code, to a caller without the reference");
});

await check("15d. a STORED order that carries promoPercent, discountKsh and itemsSubtotal (written before this change) is answered without them", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  const stored = await record();
  Object.assign(stored, LEGACY_FIELDS, { promoAmountOff: 100 });
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  const res = await askStatus(body);
  const text = await res.text();
  eq(JSON.parse(text).breakdown.promoCode, "ALEX10", "the code is still there");
  eq(Object.keys(JSON.parse(text).breakdown).sort(), ["fee", "promoCode", "subtotal", "total"], "and nothing else");
  eq(NO_FIGURES.test(text), false, "no discount, percent, amountOff or itemsSubtotal anywhere in the body");
});

await check("15b. (a guard: passes before the change too) an order with no code answers with exactly the breakdown keys it always had", async () => {
  const body = await pushPromoThenAge(tee());
  const { breakdown } = await (await askStatus(body)).json();
  eq(Object.keys(breakdown).sort(), ["fee", "subtotal", "total"], "keys");
});

await check("15c. a recorded discount of 0 is not sent either: the key does not exist in the answer", async () => {
  await seedPromo("ALEX10");
  const body = await pushPromoThenAge(tee({ promo: "ALEX10" }));
  const stored = await record();
  stored.discountKsh = 0;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  const text = await (await askStatus(body)).text();
  eq(NO_FIGURES.test(text), false, "no discount key, not even as 0");
});

await check("16. no raw phone number appears in any KV key written during a full promo order", async () => {
  await seedPromo("TEAM15-TEST", { oncePerPhone: true, percent: 15 });
  const written = [];
  const put = kv.put.bind(kv);
  kv.put = async (key, value, opts) => {
    written.push(key);
    return put(key, value, opts);
  };
  const body = await pushPromoThenAge(tee({ promo: "TEAM15-TEST" }));
  await askStatus(body);
  await hit(callbackBody({ amount: 1020 }));
  const keys = [...written, ...kv.store.keys()];
  for (const key of keys) {
    for (const raw of ["0712345678", "712345678", "254712345678"]) lacks(key, raw, `KV key ${key}`);
  }
  const phoneKeys = keys.filter((k) => k.startsWith("promo-phone:"));
  if (phoneKeys.length === 0) throw new Error("no promo-phone key was written, so this case proved nothing");
  if (!/^promo-phone:TEAM15-TEST:[0-9a-f]{64}$/.test(phoneKeys[0])) throw new Error(`unexpected key shape: ${phoneKeys[0]}`);
});

await check("17. the cap counts markers: maxUses 2 with 2 markers is refused, with 1 marker accepted; ALEX100's markers are not ALEX10's", async () => {
  await seedPromo("ALEX10", { maxUses: 2 });
  await seedMarkers("ALEX10", 2);
  eq((await push(tee({ promo: "ALEX10" }))).status, 400, "2 of 2");
  kv.store.delete("promo-use:ALEX10:MA-SEED-1");
  eq((await push(tee({ promo: "ALEX10" }))).status, 200, "1 of 2");
  await seedMarkers("ALEX100", 5);
  eq((await push(tee({ promo: "ALEX10" }))).status, 200, "1 of 2 beside five markers on ALEX100");
});

await check("17b. the cap follows the list cursor to the end: 5 markers over pages of 2 refuse maxUses 5, 4 accept", async () => {
  kv.pageSize = 2;
  await seedPromo("ALEX10", { maxUses: 5 });
  await seedMarkers("ALEX10", 5);
  eq((await push(tee({ promo: "ALEX10" }))).status, 400, "5 of 5 across three pages");
  kv.store.delete("promo-use:ALEX10:MA-SEED-4");
  eq((await push(tee({ promo: "ALEX10" }))).status, 200, "4 of 5 across two pages");
});

await check("17c. a failed list is unavailable, not 'invalid'; a code with no cap never lists", async () => {
  await seedPromo("CAPPED", { maxUses: 5 });
  await seedPromo("ALEX10");
  kv.failLists = true;
  const res = await push(tee({ promo: "CAPPED" }));
  eq(res.status, 503, "status");
  has((await res.json()).message, "not responding right now", "says it is us");
  eq(pushes.length, 0, "nothing was pushed");
  /* An uncapped code never lists ITS OWN prefix. It no longer follows that the
     push survives a failed list: the stock count lists too, and a push that
     cannot count stock is a 503 whatever the code (S10). What is asserted here is
     the narrower, still-true thing: no promo-use list was asked for. */
  kv.failLists = false;
  kv.listed.length = 0;
  await push(tee({ promo: "ALEX10" }));
  eq(kv.listed.filter((p) => p.startsWith("promo-use:")), [], "an uncapped code does not list its uses");
});

await check("17d. a promo record that is not JSON is a bad record: the common 400, never a 503", async () => {
  const reference = await (await push(tee({ promo: "NOSUCH" }))).text();
  /* Straight into KV, not through seedPromo(), which would write valid JSON. */
  for (const raw of ["{not json", "null", "[]", "42", '"ALEX10"', "{"]) {
    await kv.put("promo:BADJSON", raw);
    const res = await push(tee({ promo: "BADJSON" }));
    eq(res.status, 400, `status for ${JSON.stringify(raw)}`);
    eq(await res.text(), reference, `body for ${JSON.stringify(raw)}`);
  }
  eq(pushes.length, 0, "nothing was pushed");
});

await check("a promo that cannot be read (KV down) is unavailable, not 'invalid', and nothing is pushed", async () => {
  kv.failReads = true;
  const res = await push(tee({ promo: "ALEX10" }));
  eq(res.status, 503, "status");
  has((await res.json()).message, "not responding right now", "says it is us");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("markers and phone keys are written with no expirationTtl, the promo record is never written, and the code is never logged beside a phone number", async () => {
  await seedPromo("ALEX10", { oncePerPhone: true });
  const puts = [];
  const put = kv.put.bind(kv);
  kv.put = async (key, value, opts) => {
    puts.push([key, opts]);
    return put(key, value, opts);
  };
  const lines = [];
  const log = console.log;
  console.log = (...a) => lines.push(a.join(" "));
  try {
    const body = await pushPromoThenAge(tee({ promo: "ALEX10", phone: "0712345678" }));
    await askStatus(body);
    await hit(callbackBody({ amount: 1080 }));
    kv.failReads = true;
    await push(tee({ promo: "ALEX10" }));
  } finally {
    console.log = log;
  }
  eq(puts.filter(([k]) => k === "promo:ALEX10"), [], "the handlers never write the promo record");
  const useWrites = puts.filter(([k]) => k.startsWith("promo-use:") || k.startsWith("promo-phone:"));
  eq(useWrites.length, 2, "one marker and one phone key");
  eq(useWrites.map(([, opts]) => opts), [undefined, undefined], "no options, so no seven-day expiry (putPending would add one)");
  for (const line of lines) {
    if (line.includes("ALEX10") && (line.includes("254712345678") || line.includes("0712345678") || line.includes("Amina"))) {
      throw new Error(`a log line carries the code and a buyer: ${line}`);
    }
  }
});


/* ================= the promo preview, /api/promo/check =================
 *
 * ADVISORY, and these cases hold it to that: it never writes, never counts a use,
 * never reads a figure from the request, and its figures are the ones the push then
 * sends to Daraja. Case P1 is the one that matters most — the previewed total and
 * the amount asked of the buyer's phone are asserted equal, in the same case, from
 * the same basket. */

const checkPromo = (body, env = baseEnv(), method = "POST") =>
  promoCheck({
    request: new Request(`${ORIGIN}/api/promo/check`, {
      method,
      body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    }),
    env,
  });
const basket = (slug = "tee-1200", qty = 1) => [{ slug, qty }];
/* What the checkout page shows as the total: the server's own, for the county it
   was asked about. The page does no arithmetic. */
const previewedTotal = (answer) => answer.total;

await check("P1. preview of ALEX10 on KSh 1,200 for Kirinyaga: the code and the total 1,330, and the push then sends exactly the previewed total", async () => {
  await seedPromo("ALEX10");
  const res = await checkPromo({ promo: "ALEX10", lines: basket(), county: "kirinyaga" });
  eq(res.status, 200, "status");
  const answer = await res.json();
  eq(answer, { ok: true, code: "ALEX10", total: 1330 }, "the preview, exactly these three keys: 1,200 - 120 + 250");
  const pushed = await push(tee({ promo: "ALEX10", county: "kirinyaga" }));
  eq(pushed.status, 200, "the push");
  eq(pushes[0].Amount, previewedTotal(answer), "amount sent to Daraja equals the previewed total");
  eq((await pushed.json()).total, previewedTotal(answer), "total the push reports equals the previewed total");
});

await check("P2. preview and push agree on rounding too: KSh 1,399 at 10% is 139.9, discount 139 on both, total 1,260", async () => {
  await seedPromo("ALEX10");
  const answer = await (await checkPromo({ promo: "ALEX10", lines: basket("tee-1399"), county: "nairobi-cbd" })).json();
  eq(answer.total, 1260, "preview");
  await push(tee({ promo: "ALEX10" }, "tee-1399"));
  eq(pushes[0].Amount, previewedTotal(answer), "Daraja amount, Nairobi CBD delivery free");
});

await check("P3. a code typed in lower case with spaces previews as the canonical code (the server normalises and returns it)", async () => {
  await seedPromo("ALEX10");
  const answer = await (await checkPromo({ promo: "  alex10 ", lines: basket(), county: "nairobi-cbd" })).json();
  eq(answer, { ok: true, code: "ALEX10", total: 1080 }, "the canonical code and the total");
});

await check("P4. a client price, percent, discount or total in the request is read past: the catalogue and the record decide", async () => {
  await seedPromo("ALEX10");
  const answer = await (
    await checkPromo({
      promo: "ALEX10",
      county: "nairobi-cbd",
      lines: [{ slug: "tee-1200", qty: 1, price: 1, amount: 1, discount: 999 }],
      price: 1,
      percent: 99,
      discountKsh: 999,
      itemsSubtotal: 1,
      total: 1,
    })
  ).json();
  eq(answer, { ok: true, code: "ALEX10", total: 1080 }, "catalogue price 1,200 and the record's 10 percent");
});

await check("P5. a quantity multiplies the catalogue price: 3 x 1,200 = 3,600, 10% = 360", async () => {
  await seedPromo("ALEX10");
  const answer = await (await checkPromo({ promo: "ALEX10", lines: basket("tee-1200", 3), county: "nairobi-cbd" })).json();
  eq(answer.total, 3240, "3,600 - 360, Nairobi CBD delivery free");
});

await check("P6. an unknown, ended, unstarted, switched-off and used-up code, and a malformed one, all answer with ONE body", async () => {
  await seedPromo("ENDED", { endsAt: PAST });
  await seedPromo("LATER", { startsAt: FAR });
  await seedPromo("OFF", { active: false });
  await seedPromo("FULL", { maxUses: 1 });
  await seedMarkers("FULL", 1);
  const bodies = [];
  for (const code of ["NOSUCH", "ENDED", "LATER", "OFF", "FULL", "x", "has space", "", "   "]) {
    const res = await checkPromo({ promo: code, lines: basket() });
    eq(res.status, 200, `status for ${JSON.stringify(code)}`);
    bodies.push(await res.text());
  }
  eq(new Set(bodies).size, 1, "every refusal is the same body, byte for byte");
  const refused = JSON.parse(bodies[0]);
  eq(refused.ok, false, "ok false");
  has(refused.message, "not valid or has ended", "the message says what happened");
  has(refused.message, "0753 181 901", "and carries the shop number");
  eq(Object.keys(refused).sort(), ["message", "ok"], "no field that tells the reasons apart");
});

await check("P7. a code that is not a string is refused the same way, never read as no code", async () => {
  await seedPromo("ALEX10");
  const refused = await (await checkPromo({ promo: "NOSUCH", lines: basket() })).text();
  for (const promo of [10, ["ALEX10"], { code: "ALEX10" }, true, null, undefined]) {
    const res = await checkPromo({ promo, lines: basket() });
    eq(await res.text(), refused, `promo ${JSON.stringify(promo)}`);
  }
});

await check("P8. it NEVER writes to KV: no marker, no counter, no promo record change, no throttle key", async () => {
  await seedPromo("ALEX10", { maxUses: 5, oncePerPhone: true });
  const writes = [];
  const put = kv.put.bind(kv);
  kv.put = async (...args) => (writes.push(args[0]), put(...args));
  const before = [...kv.store.entries()];
  for (const promo of ["ALEX10", "NOSUCH", "alex10"]) {
    await checkPromo({ promo, lines: basket() });
  }
  eq(writes, [], "no put at all");
  eq([...kv.store.entries()], before, "the store is exactly as it was");
  eq(markers("ALEX10"), [], "no use counted");
});

await check("P9. asking does not use the code up: a code with one use left previews twice, and the push still takes it", async () => {
  await seedPromo("LAST1", { maxUses: 1 });
  eq((await (await checkPromo({ promo: "LAST1", lines: basket() })).json()).ok, true, "first preview");
  eq((await (await checkPromo({ promo: "LAST1", lines: basket() })).json()).ok, true, "second preview");
  eq((await push(tee({ promo: "LAST1" }))).status, 200, "the push is not refused");
});

await check("P10. a used-up code previews as refused, from the markers, exactly as the push counts it", async () => {
  await seedPromo("CAPPED", { maxUses: 2 });
  await seedMarkers("CAPPED", 2);
  eq((await (await checkPromo({ promo: "CAPPED", lines: basket() })).json()).ok, false, "preview");
  eq((await push(tee({ promo: "CAPPED" }))).status, 400, "and the push agrees");
});

await check("P11. STATED LIMIT: once-per-phone cannot be judged without a phone, so the preview says ok and the push is the one that refuses", async () => {
  const { phoneKey } = await loadPromo();
  await seedPromo("TEAM15-TEST", { percent: 15, oncePerPhone: true });
  await kv.put(`promo-phone:TEAM15-TEST:${await phoneKey("254712345678")}`, "MA-OLD");
  eq((await (await checkPromo({ promo: "TEAM15-TEST", lines: basket() })).json()).ok, true, "the preview cannot know");
  const refused = await push(tee({ promo: "TEAM15-TEST" }));
  eq(refused.status, 400, "the push refuses it");
  eq(pushes.length, 0, "and sends nothing to Daraja");
});

await check("P12. an unreadable request is a 400, never a priced one: bad JSON, no lines, too many, a duplicate, a bad quantity, an unknown slug", async () => {
  await seedPromo("ALEX10");
  const withLines = (lines) => JSON.stringify({ promo: "ALEX10", lines });
  const bad = [
    "not json",
    "null",
    "[]",
    JSON.stringify({ promo: "ALEX10" }),
    withLines([]),
    withLines("tee-1200"),
    withLines(Array.from({ length: 11 }, (_, i) => ({ slug: i ? "tee-1399" : "tee-1200", qty: 1 }))),
    withLines([{ slug: "tee-1200", qty: 1 }, { slug: "tee-1200", qty: 1 }]),
    withLines([{ slug: "tee-1200", qty: 0 }]),
    withLines([{ slug: "tee-1200", qty: 1.5 }]),
    withLines([{ slug: "tee-1200", qty: "2" }]),
    withLines([{ slug: "tee-1200", qty: 100 }]),
    withLines([{ slug: "nope", qty: 1 }]),
    withLines([{ slug: 7, qty: 1 }]),
    withLines([null]),
    withLines([{ slug: "__proto__", qty: 1 }]),
  ];
  for (const body of bad) {
    const res = await checkPromo(body);
    eq(res.status, 400, `status for ${body.slice(0, 60)}`);
    eq((await res.json()).ok, false, `ok for ${body.slice(0, 60)}`);
  }
});

await check("P13. a KV that cannot be read is a 503 with its own message, NOT the refusal, and the code is not logged", async () => {
  await seedPromo("ALEX10");
  kv.failReads = true;
  const lines = [];
  const log = console.log;
  console.log = (line) => lines.push(String(line));
  let res;
  try {
    res = await checkPromo({ promo: "ALEX10", lines: basket() });
  } finally {
    console.log = log;
  }
  eq(res.status, 503, "status");
  const body = await res.json();
  eq(body.ok, false, "ok false");
  lacks(body.message, "not valid", "an outage is not worded as an invalid code");
  has(body.message, "0753 181 901", "and carries the shop number");
  eq(lines.length, 1, "one log line");
  lacks(lines.join(" "), "ALEX10", "the code is not logged");
});

await check("P14. a list that fails while counting uses is a 503 too, not a refusal", async () => {
  await seedPromo("CAPPED", { maxUses: 3 });
  kv.failLists = true;
  eq((await checkPromo({ promo: "CAPPED", lines: basket() })).status, 503, "status");
});

await check("P15. only POST: GET is 405, and a response is never cached or sniffed", async () => {
  const get = await checkPromo(null, baseEnv(), "GET");
  eq(get.status, 405, "GET");
  eq(get.headers.get("Allow"), "POST", "Allow");
  await seedPromo("ALEX10");
  const ok = await checkPromo({ promo: "ALEX10", lines: basket() });
  eq(ok.headers.get("Cache-Control"), "no-store", "no-store");
  eq(ok.headers.get("X-Content-Type-Options"), "nosniff", "nosniff");
});

await check("P16. a sold-out line is priced by the preview (stock is the push's to refuse, and it does, by name)", async () => {
  await seedPromo("ALEX10");
  eq((await (await checkPromo({ promo: "ALEX10", lines: basket("faith-hoodie") })).json()).ok, true, "priced from the catalogue regardless of stock");
  eq((await push(tee({ promo: "ALEX10" }, "faith-hoodie"))).status, 409, "the push says sold out");
});

await check("P17. the refusal in the preview and the refusal from the push say the same thing, apart from what each can claim", async () => {
  const previewed = (await (await checkPromo({ promo: "NOSUCH", lines: basket() })).json()).message;
  const pushed = await (await push(tee({ promo: "NOSUCH" }))).json();
  eq(pushed.field, "promo", "the push names the field");
  eq(
    previewed,
    pushed.message.replace(" Nothing has been charged.", "").replace("Remove the code", "Remove it"),
    "same words"
  );
});

/* ================= stock that counts down: sold: markers =================
 *
 * A paid order writes one sold:<slug>:<reference> marker per line, and an order
 * is checked against stock MINUS the markers written since the figure was
 * counted. Nothing writes the catalogue; the catalogue is a file in the build.
 * Every figure is in the case name. */

const sold = (slug, reference, qty, at) =>
  kv.put(`sold:${slug}:${reference}`, String(qty), { metadata: { qty, at } });
const soldKeys = (slug = "") => [...kv.store.keys()].filter((k) => k.startsWith(`sold:${slug}`)).sort();
const seedSold = async (slug, n, at = COUNTED + 60_000) => {
  for (let i = 0; i < n; i++) await sold(slug, `MA-SEED-${i}`, 1, at);
};
const stockOrder = (lines, extra = {}) => ({ ...ORDER, items: lines, ...extra });
const catalogueEntry = (slug) => globalThis.__catalogue.find((p) => p.slug === slug);

await check("S1. stock 20, 0 sold: an order for 1 is accepted; with 20 sold after the count, an order for 1 is refused (409) and nothing is pushed", async () => {
  eq((await push(stockOrder([{ slug: "tee-1", qty: 1 }]))).status, 200, "accepted with none sold");
  eq(pushes.length, 1, "one push");
  resetAll();
  await seedSold("tee-1", 20);
  const res = await push(stockOrder([{ slug: "tee-1", qty: 1 }]));
  eq(res.status, 409, "status");
  has((await res.json()).message, "Tee 1 is sold out, so this order cannot be sent", "the existing sold-out message");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("S2. stock 20, 18 sold: an order for 2 is accepted, an order for 3 is refused naming 2", async () => {
  await seedSold("tee-1", 18);
  eq((await push(stockOrder([{ slug: "tee-1", qty: 2 }]))).status, 200, "2 of 2 remaining");
  const res = await push(stockOrder([{ slug: "tee-1", qty: 3 }]));
  eq(res.status, 409, "3 of 2 remaining");
  has((await res.json()).message, "only 2 of the Tee 1 left", "prints what remains, not the catalogue's 20");
});

await check("S3. stock 20: 5 sold before the count are not subtracted, 1 sold at the count is", async () => {
  for (let i = 0; i < 5; i++) await sold("tee-1", `MA-OLD-${i}`, 1, COUNTED - 1);
  await sold("tee-1", "MA-AT", 1, COUNTED);
  eq((await push(stockOrder([{ slug: "tee-1", qty: 19 }]))).status, 200, "19 of 19 remaining");
  const res = await push(stockOrder([{ slug: "tee-1", qty: 20 }]));
  eq(res.status, 409, "20 of 19 remaining");
  has((await res.json()).message, "only 19 of the Tee 1 left", "the figure");
});

const stockPair = [
  { slug: "tee-1", qty: 2 },
  { slug: "tee-12", qty: 1 },
];

await check("S4. a paid callback writes one marker per line, qty 2 and qty 1, each with a time", async () => {
  const before = Date.now();
  const { reference } = await (await push(stockOrder(stockPair))).json();
  eq(soldKeys().length, 0, "nothing is written by the push");
  await hit(callbackBody({ amount: 3000 }));
  eq(soldKeys(), [`sold:tee-1:${reference}`, `sold:tee-12:${reference}`].sort(), "one key per line");
  eq(kv.store.get(`sold:tee-1:${reference}`), "2", "value is the quantity as a string");
  eq(kv.store.get(`sold:tee-12:${reference}`), "1", "value is the quantity as a string");
  const m = kv.meta.get(`sold:tee-1:${reference}`);
  eq(m.qty, 2, "metadata qty");
  if (!(Number.isInteger(m.at) && m.at >= before && m.at <= Date.now())) throw new Error(`metadata at is ${m.at}`);
});

await check("S4b. a replayed callback, and a callback overlapping a status query, leave exactly one marker per line", async () => {
  await push(stockOrder(stockPair));
  await hit(callbackBody({ amount: 3000 }));
  await hit(callbackBody({ amount: 3000 }));
  eq(soldKeys().length, 2, "after a replay");
  resetAll();
  const body = await (await push(stockOrder(stockPair))).json();
  const stored = await record();
  stored.pushedAt = Date.now() - 120_000;
  stored.createdAt = stored.pushedAt;
  await kv.put("ws_CO_TEST_1", JSON.stringify(stored));
  kv.yieldOps = true;
  await Promise.all([hit(callbackBody({ amount: 3000 })), askStatus(body)]);
  kv.yieldOps = false;
  eq((await record()).status, "paid", "paid");
  eq(soldKeys(), [`sold:tee-1:${body.reference}`, `sold:tee-12:${body.reference}`].sort(), "one per line");
});

await check("S5. a cancelled prompt, a mismatched amount and a failed payment write no marker", async () => {
  await push(stockOrder(stockPair));
  await hit(callbackBody({ code: 1032 }));
  eq((await record()).status, "failed", "cancelled");
  eq(soldKeys().length, 0, "no marker after a cancellation");
  resetAll();
  await push(stockOrder(stockPair));
  await hit(callbackBody({ amount: 1 }));
  eq((await record()).status, "mismatch", "mismatch");
  eq(soldKeys().length, 0, "no marker after a mismatched amount");
  resetAll();
  await push(stockOrder(stockPair));
  await hit(callbackBody({ code: 2001 }));
  eq((await record()).status, "failed", "failed");
  eq(soldKeys().length, 0, "no marker after a failed payment");
  /* The control: the same order, paid, DOES write them. Without it every line
     above passes on a build that writes nothing at all. */
  resetAll();
  await push(stockOrder(stockPair));
  await hit(callbackBody({ amount: 3000 }));
  eq(soldKeys().length, 2, "the same order, paid, writes its markers");
});

await check("S6. two different orders for the last unit, both accepted, settled together with KV yielding, leave both markers (the in-flight overshoot, documented)", async () => {
  checkoutIds = ["ws_CO_A", "ws_CO_B"];
  const one = { slug: "last-one", qty: 1 };
  const a = await (await push(stockOrder([one]))).json();
  const b = await (await push(stockOrder([one], { phone: "0722345678" }))).json();
  eq(pushes.length, 2, "nothing reserves stock at push time: both were accepted");
  kv.yieldOps = true;
  await Promise.all([hit(callbackBody({ id: "ws_CO_A", amount: 1000 })), hit(callbackBody({ id: "ws_CO_B", amount: 1000 }))]);
  kv.yieldOps = false;
  eq(soldKeys("last-one"), [`sold:last-one:${a.reference}`, `sold:last-one:${b.reference}`].sort(), "both counted");
  eq((await push(stockOrder([one], { phone: "0733345678" }))).status, 409, "a third buyer is now refused");
});

await check("S7. a failed marker write leaves the order pending and the retry pays it with one marker; a failed paid write after the markers is recovered with still one", async () => {
  const { reference } = await (await push(stockOrder(stockPair))).json();
  kv.failWritesTo = (key) => key.startsWith("sold:");
  eq((await hit(callbackBody({ amount: 3000 }))).status, 500, "the callback answers 500 so Safaricom retries");
  kv.failWritesTo = null;
  eq((await record()).status, "pending", "still pending");
  eq((await hit(callbackBody({ amount: 3000 }))).status, 200, "the retry");
  eq((await record()).status, "paid", "paid by the retry");
  eq(soldKeys(), [`sold:tee-1:${reference}`, `sold:tee-12:${reference}`].sort(), "one marker per line");
  resetAll();
  const second = await (await push(stockOrder(stockPair))).json();
  kv.failWritesTo = (key) => key === "ws_CO_TEST_1";
  eq((await hit(callbackBody({ amount: 3000 }))).status, 500, "the paid write failed after the markers landed");
  eq(soldKeys().length, 2, "the markers are already down");
  kv.failWritesTo = null;
  await hit(callbackBody({ amount: 3000 }));
  eq((await record()).status, "paid", "paid by the retry");
  eq(soldKeys(), [`sold:tee-1:${second.reference}`, `sold:tee-12:${second.reference}`].sort(), "still one marker per line");
});

await check("S8. 12 sold of tee-12 do not reduce tee-1: the trailing colon on the prefix", async () => {
  await seedSold("tee-12", 12);
  eq((await push(stockOrder([{ slug: "tee-1", qty: 20 }]))).status, 200, "tee-1 still has all 20");
  const res = await push(stockOrder([{ slug: "tee-12", qty: 9 }]));
  eq(res.status, 409, "tee-12 has 8");
  has((await res.json()).message, "only 8 of the Tee 12 left", "its own figure");
});

await check("S9. raising stock and stockCountedAt in the catalogue restores availability", async () => {
  await seedSold("tee-1", 20);
  eq((await push(stockOrder([{ slug: "tee-1", qty: 1 }]))).status, 409, "sold out");
  const entry = catalogueEntry("tee-1");
  const was = { ...entry };
  try {
    await new Promise((resolve) => setTimeout(resolve, 5));
    entry.stock = 15;
    entry.stockCountedAt = new Date().toISOString().replace("Z", "+00:00");
    eq((await push(stockOrder([{ slug: "tee-1", qty: 15 }]))).status, 200, "the 20 earlier sales are before the new count");
  } finally {
    Object.assign(entry, was);
  }
});

await check("S10. a failed list is a 503 with the existing message, and pushes nothing", async () => {
  kv.failLists = true;
  const res = await push(stockOrder([{ slug: "tee-1", qty: 1 }]));
  eq(res.status, 503, "status");
  has((await res.json()).message, "not responding right now", "says it is us");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("S10b. a sold-out product is refused without a list: stock 0 needs no count", async () => {
  kv.failLists = true;
  eq((await push(stockOrder([{ slug: "faith-hoodie", qty: 1 }]))).status, 409, "sold out, not 503");
});

await check("S11. markers with no usable metadata count as 0, are logged by reference only, and do not throw", async () => {
  await kv.put("sold:tee-1:MA-BAD-ONE", "5");
  await kv.put("sold:tee-1:MA-BAD-TWO", "5", { metadata: { qty: 5.5, at: COUNTED + 1 } });
  await kv.put("sold:tee-1:MA-BAD-3", "5", { metadata: { qty: "5", at: COUNTED + 1 } });
  const lines = [];
  const realLog = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  let res;
  try {
    res = await push(stockOrder([{ slug: "tee-1", qty: 20 }]));
  } finally {
    console.log = realLog;
  }
  eq(res.status, 200, "all 20 still available: the malformed markers count as 0");
  const logged = lines.filter((l) => l.includes("sold_marker_malformed"));
  eq(logged.length, 3, "one log line per malformed marker");
  for (const l of logged) {
    const entry = JSON.parse(l);
    eq(Object.keys(entry).sort(), ["at", "code", "reference"], "only a place, a code and a reference");
    if (!/^MA-BAD-/.test(entry.reference)) throw new Error(`reference ${entry.reference}`);
    lacks(l, "Tee 1", "a product name in the log");
    lacks(l, ":5", "a quantity in the log");
  }
});

await check("S12. a marker is keyed by the reference alone, never a name, phone or number", async () => {
  const { reference } = await (await push(stockOrder(stockPair))).json();
  await hit(callbackBody({ amount: 3000 }));
  eq(soldKeys().length, 2, "there are markers to inspect");
  for (const key of soldKeys()) {
    lacks(key, "Amina", "the buyer's name in a key");
    lacks(key, "0712345678", "the buyer's number in a key");
    lacks(key, "254712345678", "the buyer's number in a key");
    has(key, reference, "the reference");
  }
  for (const m of kv.meta.values()) eq(Object.keys(m).sort(), ["at", "qty"], "metadata keys");
});

await check("S13. an order with a promo code writes both its promo and its sold markers, and Daraja is asked for the same amount", async () => {
  await seedPromo("ALEX10");
  const { reference } = await (await push(stockOrder([{ slug: "tee-1", qty: 2 }], { promo: "ALEX10" }))).json();
  eq(pushes[0].Amount, 1800, "2 x 1,000 less 10 percent, delivery 0");
  await hit(callbackBody({ amount: 1800 }));
  eq((await record()).status, "paid", "paid");
  eq(markers("ALEX10"), [`promo-use:ALEX10:${reference}`], "the promo marker");
  eq(soldKeys(), [`sold:tee-1:${reference}`], "the sold marker");
});

await check("S14. a product with no stockCountedAt in the catalogue subtracts every sale it has", async () => {
  await sold("crew-tee", "MA-ANY", 5, 1);
  const res = await push({ ...ORDER, items: [{ slug: "crew-tee", qty: 2 }] });
  eq(res.status, 409, "6 less 5 leaves 1");
  has((await res.json()).message, "only 1 of the Crew tee left", "figure");
});

await check("S15. an uncapped promo code never lists its own prefix; the only list a push makes is the stock count", async () => {
  await seedPromo("ALEX10");
  await push(stockOrder([{ slug: "tee-1", qty: 1 }], { promo: "ALEX10" }));
  eq(kv.listed.filter((p) => p.startsWith("promo-use:")), [], "no promo-use list");
  eq(kv.listed.filter((p) => p.startsWith("sold:")), ["sold:tee-1:"], "the stock list");
});

const EXPECT_OPS = { accepted: { list: 1, get: 2, put: 6 }, refused: { list: 1, get: 0, put: 0 }, promo: { list: 1, get: 3, put: 7 } };

await check("S20. a sale keeps its first time: markers land, the paid write fails, the count is moved later, the retry succeeds, and the sale is NOT subtracted from the new count", async () => {
  const { reference } = await (await push(stockOrder([{ slug: "tee-1", qty: 2 }]))).json();
  kv.failWritesTo = (key) => key === "ws_CO_TEST_1";
  eq((await hit(callbackBody({ amount: 2000 }))).status, 500, "the paid write failed after the marker landed");
  kv.failWritesTo = null;
  const first = kv.meta.get(`sold:tee-1:${reference}`).at;
  const entry = catalogueEntry("tee-1");
  const was = { ...entry };
  try {
    /* A recount, taken after the sale and before the retry. */
    await new Promise((resolve) => setTimeout(resolve, 5));
    entry.stockCountedAt = new Date().toISOString().replace("Z", "+00:00");
    await new Promise((resolve) => setTimeout(resolve, 5));
    eq((await hit(callbackBody({ amount: 2000 }))).status, 200, "the retry");
    eq((await record()).status, "paid", "paid by the retry");
    eq(kv.meta.get(`sold:tee-1:${reference}`).at, first, "the time is the first write's");
    eq((await push(stockOrder([{ slug: "tee-1", qty: 20 }], { phone: "0722345678" }))).status, 200, "the sale predates the recount, so all 20 are still there");
  } finally {
    Object.assign(entry, was);
  }
});

await check("S20b. a marker whose stored time is unusable is overwritten with a new one", async () => {
  const { reference } = await (await push(stockOrder([{ slug: "tee-1", qty: 1 }]))).json();
  await kv.put(`sold:tee-1:${reference}`, "1", { metadata: { qty: 1, at: "yesterday" } });
  await hit(callbackBody({ amount: 1000 }));
  if (!Number.isFinite(kv.meta.get(`sold:tee-1:${reference}`).at)) throw new Error("the bad time was kept");
});

await check("S21a. an order is refused only because of sales on page 2 and later (pages of 2)", async () => {
  kv.pageSize = 2;
  const entry = catalogueEntry("tee-1");
  const was = { ...entry };
  try {
    entry.stock = 5;
    /* Page 1 holds two sales from before the count, which do not count. The five
       that do are on pages 2 and 3. */
    await sold("tee-1", "MA-A1", 1, COUNTED - 1);
    await sold("tee-1", "MA-A2", 1, COUNTED - 1);
    for (let i = 1; i <= 5; i++) await sold("tee-1", `MA-B${i}`, 1, COUNTED + 1000);
    const res = await push(stockOrder([{ slug: "tee-1", qty: 1 }]));
    eq(res.status, 409, "5 of 5 sold, all of them past page 1");
    has((await res.json()).message, "sold out", "refused");
    kv.store.delete("sold:tee-1:MA-B5");
    kv.meta.delete("sold:tee-1:MA-B5");
    eq((await push(stockOrder([{ slug: "tee-1", qty: 1 }]))).status, 200, "4 of 5 sold leaves 1");
  } finally {
    Object.assign(entry, was);
  }
});

await check("S21b. an empty page that carries a cursor, then a page with sales, is followed to the sales", async () => {
  await seedSold("tee-1", 20);
  kv.emptyFirstPage = true;
  eq((await push(stockOrder([{ slug: "tee-1", qty: 1 }]))).status, 409, "20 of 20 sold, behind an empty page");
});

await check("S21c. an incomplete page with no cursor is a 503 and pushes nothing", async () => {
  await seedSold("tee-1", 3);
  kv.noCursor = true;
  const res = await push(stockOrder([{ slug: "tee-1", qty: 1 }]));
  eq(res.status, 503, "status");
  has((await res.json()).message, "not responding right now", "says it is us");
  eq(pushes.length, 0, "nothing was pushed");
});

/* The cost of an order in KV operations, read off the harness's own counters.
   Pinned, so a change to how often the code touches KV fails here rather than on
   the Cloudflare invoice. Seeding is not counted; each figure starts from a
   reset. */
const opsSince = () => ({ ...kv.ops });
const zeroOps = () => {
  kv.ops = { list: 0, get: 0, put: 0 };
};

await check("S22. KV operations: one accepted order for one line, push through paid settlement; one refused for stock; one with a promo code", async () => {
  const one = stockOrder([{ slug: "tee-1", qty: 1 }]);
  await push(one);
  await hit(callbackBody({ amount: 1000 }));
  const accepted = opsSince();

  resetAll();
  await seedSold("tee-1", 20);
  zeroOps();
  await push(one);
  const refused = opsSince();

  resetAll();
  await seedPromo("ALEX10");
  zeroOps();
  await push({ ...one, promo: "ALEX10" });
  await hit(callbackBody({ amount: 900 }));
  const promo = opsSince();

  console.log(`        ops (list/get/put): accepted ${JSON.stringify(accepted)}  refused ${JSON.stringify(refused)}  promo ${JSON.stringify(promo)}`);
  eq(accepted, EXPECT_OPS.accepted, "one accepted order, one line");
  eq(refused, EXPECT_OPS.refused, "one order refused for stock");
  eq(promo, EXPECT_OPS.promo, "one order with a promo code");
});

/* ================= the build-time guard on stockCountedAt =================
 *
 * products.ts is checked at module load by the build. It is TypeScript and the
 * rest of this file is JavaScript, so a copy is run with its one data import
 * substituted, exactly as the catalogue is substituted above, and Node strips the
 * types. Each case loads it fresh. */

const tsDir = join(scratch, "lib");
mkdirSync(tsDir, { recursive: true });
{
  const src = readFileSync(join(ROOT, "src", "lib", "products.ts"), "utf8");
  const patched = src
    .replace(/^import data from .*$/m, "const data = globalThis.__products;")
    .replace(/^import options from .*$/m, "const options = globalThis.__options;");
  if (patched === src || !patched.includes("globalThis.__options")) throw new Error("could not find the data imports — has products.ts moved them?");
  globalThis.__options = JSON.parse(readFileSync(join(ROOT, "src", "data", "options.json"), "utf8"));
  writeFileSync(join(tsDir, "products.ts"), patched, "utf8");
}
let tsLoads = 0;
const loadProducts = async (overrides) => {
  globalThis.__products = [
    {
      slug: "guard-tee", name: "Guard tee", category: "t-shirts", audience: [], price: 1000, material: null,
      fabricWeight: null, fit: null, printMethod: null, leadTimeDays: null, dispatch: null,
      stock: 20, stockCountedAt: "2026-11-17T19:42:00+03:00", photos: [], sizes: [], ...overrides,
    },
  ];
  return import(`${pathToFileURL(join(tsDir, "products.ts")).href}?n=${tsLoads++}`);
};
const colourPhoto = { src: "/img/x-1-800.aaaa1111.webp", alt: "a colour", width: 800, height: 1067 };
const throwsFor = async (overrides, wanted) => {
  try {
    await loadProducts(overrides);
  } catch (error) {
    has(error.message, "guard-tee", "names the slug");
    has(error.message, wanted, "says what is wrong");
    return;
  }
  throw new Error(`products.ts accepted ${JSON.stringify(overrides)}`);
};

await check("S16. products.ts accepts stock 20 with an offset timestamp, and stock 0 with null", async () => {
  await loadProducts({});
  await loadProducts({ stock: 0, stockCountedAt: null });
});

await check("S17. products.ts refuses stock 20 with stockCountedAt null or absent", async () => {
  await throwsFor({ stockCountedAt: null }, "stockCountedAt");
  await throwsFor({ stockCountedAt: undefined }, "stockCountedAt");
});

await check("S18. products.ts refuses a bad timestamp, one with no offset, and one in the future", async () => {
  await throwsFor({ stockCountedAt: "last Tuesday" }, "stockCountedAt");
  await throwsFor({ stockCountedAt: "2026-11-17T19:42:00" }, "offset");
  await throwsFor({ stockCountedAt: "2026-13-45T25:61:00+03:00" }, "stockCountedAt");
  await throwsFor({ stockCountedAt: "2099-01-01T00:00:00+03:00" }, "future");
});

await check("S19. products.ts refuses stock 0 with a timestamp", async () => {
  await throwsFor({ stock: 0, stockCountedAt: "2026-11-17T19:42:00+03:00" }, "stockCountedAt");
});

/* ================= no secret in the source ================= */

await check("no key, passkey or shortcode is written into the source", async () => {
  for (const file of ["_daraja.js", "_order.js", "_site.js", "_amounts.js", "_pending.js", "_promo.js", "_stock.js", "promo/check.js", "mpesa/stk.js", "mpesa/status.js", "mpesa/callback/[token].js"]) {
    const src = readFileSync(join(API, file), "utf8");
    for (const pattern of [/passkey\s*=\s*["'][A-Za-z0-9]{8,}/i, /["'][A-Za-z0-9]{40,}["']/]) {
      const hitMatch = src.match(pattern);
      if (hitMatch && !hitMatch[0].includes("ABCDEFGH")) {
        throw new Error(`${file} contains something credential-shaped: ${hitMatch[0].slice(0, 40)}`);
      }
    }
  }
});

/* ================= fixed-amount codes =================
 *
 * A record carries exactly one of percent and amountOff. The fake codes here are
 * OFF100, OFF150 and OFF200; no real code appears in this file. The discount is
 * min(amountOff, items - 1), delivery is never discounted, and no figure about
 * what a code took off leaves the server toward a browser. */

const amountRecord = (amountOff, over = {}) => ({ percent: undefined, amountOff, ...over });
const CHECK_KEYS = /discount|amountOff|percent|itemsSubtotal/i;

await check("A1. amountOff 100 on KSh 1,200: total is 1,200 - 100 = 1,100; the order keeps the figure for accounting and the response has none", async () => {
  await seedPromo("OFF100", amountRecord(100));
  const res = await push(tee({ promo: "OFF100" }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1100, "amount to Daraja");
  const text = await res.text();
  eq(NO_FIGURES.test(text), false, "no discount, percent or amountOff in the push response");
  const stored = await record();
  eq([stored.promoCode, stored.promoPercent, stored.promoAmountOff, stored.discountKsh, stored.amount], ["OFF100", null, 100, 100, 1100], "recorded");
});

await check("A2. delivery is never discounted: KSh 1,200 + Kirinyaga 250 with amountOff 150 = 1,050 + 250 = 1,300", async () => {
  await seedPromo("OFF150", amountRecord(150));
  await push(tee({ promo: "OFF150", county: "kirinyaga" }));
  eq(pushes[0].Amount, 1300, "amount to Daraja");
  const stored = await record();
  eq([stored.delivery.fee, stored.discountKsh, stored.amount], [250, 150, 1300], "fee, discount, amount");
});

await check("A3. amountOff above the items total: KSh 10 with amountOff 200 takes off 9, so the buyer pays 1 + delivery", async () => {
  await seedPromo("OFF200", amountRecord(200));
  await push(tee({ promo: "OFF200", county: "nairobi-cbd" }, "ten-bob"));
  eq(pushes[0].Amount, 1, "KSh 1, the least an STK Push can ask for");
  eq((await record()).discountKsh, 9, "discount is items - 1");
  resetAll();
  await seedPromo("OFF200", amountRecord(200));
  await push(tee({ promo: "OFF200", county: "kirinyaga" }, "ten-bob"));
  eq(pushes[0].Amount, 251, "1 + Kirinyaga 250");
  eq((await record()).discountKsh, 9, "discount, delivery untouched");
});

await check("A4. an items total of KSh 1 is refused with the one body, nothing is pushed, and no use is counted", async () => {
  await seedPromo("OFF100", amountRecord(100, { oncePerPhone: true, maxUses: 5 }));
  const unknown = await push(tee({ promo: "NOSUCH" }));
  const refused = await push(tee({ promo: "OFF100" }, "one-bob"));
  eq(refused.status, 400, "status");
  eq(await refused.text(), await unknown.text(), "byte-identical to an unknown code");
  eq(pushes.length, 0, "nothing was pushed");
  eq(markers("OFF100"), [], "no use marker");
  eq([...kv.store.keys()].filter((k) => k.startsWith("promo-phone:")), [], "no phone key");
  /* The preview says the same thing, in the same words. */
  const previewUnknown = await (await checkPromo({ promo: "NOSUCH", lines: basket(), county: "nairobi-cbd" })).text();
  const previewRefused = await (await checkPromo({ promo: "OFF100", lines: basket("one-bob"), county: "nairobi-cbd" })).text();
  eq(previewRefused, previewUnknown, "preview of a code that takes nothing off is byte-identical to an unknown code");
});

await check("A5. a record with both fields, neither field, amountOff 201, 0, -5, 12.5, '100', null or a nested object behaves as unknown, on the push and the preview", async () => {
  const unknownPush = await (await push(tee({ promo: "NOSUCH" }))).text();
  const unknownCheck = await (await checkPromo({ promo: "NOSUCH", lines: basket(), county: "nairobi-cbd" })).text();
  const bad = [
    { percent: 10, amountOff: 100 },
    { percent: undefined, amountOff: undefined },
    { percent: undefined, amountOff: 201 },
    { percent: undefined, amountOff: 0 },
    { percent: undefined, amountOff: -5 },
    { percent: undefined, amountOff: 12.5 },
    { percent: undefined, amountOff: "100" },
    { percent: undefined, amountOff: null },
    { percent: undefined, amountOff: [100] },
    { percent: null, amountOff: 100 },
  ];
  for (const over of bad) {
    await seedPromo("BROKEN", over);
    const label = JSON.stringify(over);
    const res = await push(tee({ promo: "BROKEN" }));
    eq(res.status, 400, `push status for ${label}`);
    eq(await res.text(), unknownPush, `push body for ${label}`);
    eq(await (await checkPromo({ promo: "BROKEN", lines: basket(), county: "nairobi-cbd" })).text(), unknownCheck, `preview body for ${label}`);
  }
  eq(pushes.length, 0, "nothing was pushed");
});

await check("A6. the edges of the typo guard are valid: amountOff 1 and 200 price, MAX_AMOUNT_OFF is 200", async () => {
  const { MAX_AMOUNT_OFF } = await loadPromo();
  eq(MAX_AMOUNT_OFF, 200, "the ceiling");
  await seedPromo("OFF1", amountRecord(1));
  await push(tee({ promo: "OFF1" }));
  eq(pushes[0].Amount, 1199, "amountOff 1");
  await seedPromo("OFF200", amountRecord(200));
  await push(tee({ promo: "OFF200" }));
  eq(pushes[1].Amount, 1000, "amountOff 200");
});

await check("A7. percent records still compute as before beside amount records: 10% of 1,200 is 120", async () => {
  await seedPromo("ALEX10");
  await push(tee({ promo: "ALEX10" }));
  eq(pushes[0].Amount, 1080, "amount to Daraja");
  const stored = await record();
  eq([stored.promoPercent, stored.promoAmountOff, stored.discountKsh], [10, null, 120], "recorded");
});

await check("A8. the preview of an amount code answers { ok, code, total } and nothing else; the total is the push's Amount", async () => {
  await seedPromo("OFF100", amountRecord(100));
  const res = await checkPromo({ promo: " off100 ", lines: basket(), county: "kirinyaga" });
  const text = await res.text();
  eq(JSON.parse(text), { ok: true, code: "OFF100", total: 1350 }, "1,200 - 100 + 250");
  eq(CHECK_KEYS.test(text), false, "no discount, amountOff, percent or itemsSubtotal key");
  await push(tee({ promo: "OFF100", county: "kirinyaga" }));
  eq(pushes[0].Amount, 1350, "the push asks for the same figure");
});

await check("A9. the preview with no county, or one that is not on the fee table, carries the code and no total", async () => {
  await seedPromo("OFF100", amountRecord(100));
  for (const county of [undefined, "", "atlantis", "__proto__", 7]) {
    const answer = await (await checkPromo({ promo: "OFF100", lines: basket(), county })).json();
    eq(answer, { ok: true, code: "OFF100" }, `county ${JSON.stringify(county)}`);
  }
});

await check("A10. maxUses and oncePerPhone behave on an amount code exactly as on a percent code", async () => {
  const { phoneKey } = await loadPromo();
  await seedPromo("OFFCAP", amountRecord(100, { maxUses: 2 }));
  await seedMarkers("OFFCAP", 2);
  await seedPromo("OFFONCE", amountRecord(100, { oncePerPhone: true }));
  await kv.put(`promo-phone:OFFONCE:${await phoneKey("254712345678")}`, "MA-OLD");
  const unknown = await (await push(tee({ promo: "NOSUCH" }))).text();
  for (const code of ["OFFCAP", "OFFONCE"]) {
    const res = await push(tee({ promo: code }));
    eq(res.status, 400, `${code} status`);
    eq(await res.text(), unknown, `${code} body`);
  }
  eq(pushes.length, 0, "nothing pushed");
  kv.store.delete("promo-use:OFFCAP:MA-SEED-1");
  eq((await push(tee({ promo: "OFFCAP" }))).status, 200, "one use left");
  eq(pushes[0].Amount, 1100, "and it prices");
});

await check("A11. a paid order with an amount code writes one marker, and the status answer still carries no figure", async () => {
  await seedPromo("OFF100", amountRecord(100));
  const body = await pushPromoThenAge(tee({ promo: "OFF100" }));
  const res = await askStatus(body);
  const text = await res.text();
  eq(JSON.parse(text).breakdown.promoCode, "OFF100", "the code");
  eq(NO_FIGURES.test(text), false, "no figure in the body");
});

await check("A12. a once-per-phone amount code is recorded as such, as a percent code is", async () => {
  await seedPromo("OFFONCE", amountRecord(100, { oncePerPhone: true }));
  await push(tee({ promo: "OFFONCE" }));
  eq((await record()).promoOncePerPhone, true, "recorded on the order");
});

await check("C1. products.ts accepts colours from options.json, with availability and their own photographs", async () => {
  await loadProducts({
    photos: [colourPhoto],
    photoKind: "render",
    colours: [{ label: "Black", available: true }, { label: "Grey", available: false, photos: [colourPhoto] }],
    sizes: [{ label: "XXL", chestCm: null, lengthCm: null, available: false }],
  });
});

await check("C2. products.ts refuses a colour not in options.json, a repeat, a non-boolean available and an empty list", async () => {
  await throwsFor({ colours: [{ label: "Pink" }] }, "Pink");
  await throwsFor({ colours: [{ label: "Black" }, { label: "Black" }] }, "repeats the colour");
  await throwsFor({ colours: [{ label: "Black", available: "yes" }] }, "available");
  await throwsFor({ colours: [] }, "non-empty");
});

await check("C3. products.ts refuses colour photographs with no photoKind, no alt text, or a path outside /img/", async () => {
  await throwsFor({ photos: [colourPhoto], colours: [{ label: "Black", photos: [colourPhoto] }] }, "photoKind");
  await throwsFor({ photoKind: "render", colours: [{ label: "Black", photos: [colourPhoto] }] }, "none of its own");
  await throwsFor({ photoKind: "render", photos: [colourPhoto], colours: [{ label: "Black", photos: [{ ...colourPhoto, alt: "" }] }] }, "alt");
  await throwsFor({ photoKind: "render", photos: [colourPhoto], colours: [{ label: "Black", photos: [{ ...colourPhoto, src: "/elsewhere/x.webp" }] }] }, "/img/");
});

/* ================= colours and sizes: distinct lines, validated, re-priced =================
   A colour product is one product on several lines. Everything about the line is
   looked up server-side; the request supplies only the two labels. */

const CT = (items, extra = {}) => ({ ...ORDER, items, ...extra });

await check("V1. two colours and sizes of one product are two lines, priced by the catalogue, each carrying its own colour and size", async () => {
  const res = await push(CT([
    { slug: "colour-tee", qty: 1, colour: "Black", size: "M" },
    { slug: "colour-tee", qty: 2, colour: "White", size: "L" },
  ]));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 3000, "3 x 1000, Nairobi CBD is free");
  eq((await record()).items, [
    { slug: "colour-tee", qty: 1, colour: "Black", size: "M", name: "Colour tee", unitPrice: 1000 },
    { slug: "colour-tee", qty: 2, colour: "White", size: "L", name: "Colour tee", unitPrice: 1000 },
  ], "two lines on the record");
});

await check("V2. the SAME colour and size twice is refused: a quantity cap cannot be stepped around by repeating a line", async () => {
  const res = await push(CT([
    { slug: "colour-tee", qty: 1, colour: "Black", size: "M" },
    { slug: "colour-tee", qty: 1, colour: "Black", size: "M" },
  ]));
  eq(res.status, 400, "status");
  eq(pushes.length, 0, "nothing pushed");
});

await check("V3. a colour switched off, unknown or missing is refused; so is a size switched off, unknown or missing", async () => {
  for (const item of [
    { colour: "Blue", size: "M" },
    { colour: "Pink", size: "M" },
    { size: "M" },
    { colour: "Black", size: "XL" },
    { colour: "Black", size: "XXL" },
    { colour: "Black" },
    { colour: 7, size: "M" },
  ]) {
    const res = await push(CT([{ slug: "colour-tee", qty: 1, ...item }]));
    eq(res.status, 400, `refused: ${JSON.stringify(item)}`);
  }
  eq(pushes.length, 0, "nothing pushed");
});

await check("V4. a colour named on a product with no colours is refused; an empty colour is refused on a coloured one", async () => {
  eq((await push(CT([{ slug: "crew-tee", qty: 1, colour: "Black" }]))).status, 400, "colour on crew-tee");
  eq((await push(CT([{ slug: "colour-tee", qty: 1, colour: "", size: "M" }]))).status, 400, "empty colour on colour-tee");
  eq(pushes.length, 0, "nothing was pushed");
});

await check("V5. A PRICE, NAME OR UNIT PRICE ON A LINE IS NEVER READ: the record carries the catalogue's", async () => {
  await push(CT([{ slug: "colour-tee", qty: 1, colour: "Black", size: "M", price: 1, unitPrice: 1, name: "Free tee" }]));
  eq(pushes[0].Amount, 1000, "amount");
  const item = (await record()).items[0];
  eq([item.name, item.unitPrice], ["Colour tee", 1000], "name and unit price from the catalogue");
});

await check("V6. STOCK IS ONE FIGURE PER PRODUCT: two lines of 15 against stock 20 are refused, though each alone would pass", async () => {
  const res = await push(CT([
    { slug: "colour-tee", qty: 15, colour: "Black", size: "M" },
    { slug: "colour-tee", qty: 15, colour: "White", size: "M" },
  ]));
  eq(res.status, 409, "status");
  has((await res.json()).message, "only 20 of the Colour tee left", "the figure");
  eq(pushes.length, 0, "nothing pushed");
});

await check("V7. a paid order with two lines of one product writes ONE sold marker holding the SUM, so stock is not undercounted", async () => {
  const res = await push(CT([
    { slug: "colour-tee", qty: 3, colour: "Black", size: "M" },
    { slug: "colour-tee", qty: 4, colour: "White", size: "L" },
  ]));
  const body = await res.json();
  eq((await hit(callbackBody({ id: body.checkoutRequestId, amount: 7000 }))).status, 200, "callback");
  eq((await record(body.checkoutRequestId)).status, "paid", "paid");
  eq(soldKeys("colour-tee"), [`sold:colour-tee:${body.reference}`], "one marker");
  const marker = await kv.getWithMetadata(`sold:colour-tee:${body.reference}`);
  eq(marker.metadata.qty, 7, "holding 3 + 4");
});

/* A colour product at KSh 10, the live-test price: the amount is the catalogue's. */
await check("V8. a colour line priced KSh 10 pushes exactly 10, whatever the client says", async () => {
  const res = await push(CT([{ slug: "ten-colour", qty: 1, colour: "Black", size: "M", price: 9999 }], { total: 1, amount: 1 }));
  eq(res.status, 200, "status");
  eq((await res.json()).total, 10, "total in the response");
  eq(pushes[0].Amount, 10, "amount sent to Daraja");
  eq((await record()).items[0].unitPrice, 10, "unit price recorded");
});

await check("V9. more than ten lines is refused 400 with the limit stated and the shop's phone number, and nothing is pushed", async () => {
  const lines = Array.from({ length: 11 }, (_, i) => ({ slug: "colour-tee", qty: 1, colour: i % 2 ? "Black" : "White", size: i < 5 ? "M" : "L" }));
  const res = await push(CT(lines));
  eq(res.status, 400, "status");
  const message = (await res.json()).message;
  has(message, "at most 10 lines", "says what happened, with the figure");
  has(message, "0753 181 901", "carries the phone number");
  lacks(message, "could not be read", "no longer the generic message");
  eq(pushes.length, 0, "nothing pushed");
});

await check("V10. a colour switched off AFTER an order was placed: the placed order is untouched and still names it, a new order for it is refused", async () => {
  const placed = await push(CT([{ slug: "colour-tee", qty: 1, colour: "Black", size: "M" }]));
  eq(placed.status, 200, "accepted while Black is on");
  const body = await placed.json();
  const entry = catalogueEntry("colour-tee");
  entry.colours.find((c) => c.label === "Black").available = false;
  try {
    const stored = await record(body.checkoutRequestId);
    eq([stored.items[0].colour, stored.items[0].size, stored.items[0].name], ["Black", "M", "Colour tee"], "the stored line is as placed");
    eq(stored.amount, 1000, "and so is the amount");
    eq((await push(CT([{ slug: "colour-tee", qty: 1, colour: "Black", size: "M" }]))).status, 400, "a NEW order for Black is refused");
    /* It still settles: the callback finds the stored order, whatever the catalogue says now. */
    eq((await hit(callbackBody({ id: body.checkoutRequestId, amount: 1000 }))).status, 200, "callback");
    eq((await record(body.checkoutRequestId)).status, "paid", "the order settles paid");
    /* The two screens that describe an order keep a line for it. */
    const mod = await loadProducts({ photos: [colourPhoto], photoKind: "render", colours: [{ label: "Black", available: false }, { label: "White" }], sizes: [{ label: "M", chestCm: null, lengthCm: null }, { label: "XL", chestCm: null, lengthCm: null, available: false }] });
    const p = mod.products[0];
    eq(mod.variantsOf(p).map((v) => v.key), ["guard-tee|White|M"], "the live pages offer only what is on");
    eq(mod.historicVariantsOf(p).map((v) => v.key).sort(), ["guard-tee", "guard-tee|Black|M", "guard-tee|Black|XL", "guard-tee|White|M", "guard-tee|White|XL"], "the order screens carry every option, off or on, and the plain-slug row");
    eq(mod.variantsOf(p).some((v) => v.key === "guard-tee"), false, "but the live pages never offer the plain-slug row");
  } finally {
    entry.colours.find((c) => c.label === "Black").available = true;
  }
});

await check("V12. an order stored BEFORE a product gained colours, as {slug, qty, size}, still has a row to appear on", async () => {
  const mod = await loadProducts({ colours: [{ label: "Black" }], sizes: [{ label: "M", chestCm: null, lengthCm: null }, { label: "L", chestCm: null, lengthCm: null }] });
  const p = mod.products[0];
  /* keyOf in cart.ts makes "guard-tee||M" of this line. A product with colours has
     no such row, and the cart then draws the line on the plain-slug row. */
  eq(mod.historicVariantsOf(p).some((v) => v.key === "guard-tee"), true, "a row exists for the old line");
  eq(mod.variantsOf(p).some((v) => v.key === "guard-tee"), false, "and it is not offered to a new buyer");
  /* No colours and no sizes: one plain row, not two. */
  const plain = await loadProducts({});
  eq(plain.historicVariantsOf(plain.products[0]).map((v) => v.key), ["guard-tee"], "no options: the plain row once");
  /* No colours, made in sizes: one row per size, and the plain row only for a past order. */
  const bySize = await loadProducts({ sizes: [{ label: "M", chestCm: null, lengthCm: null }, { label: "L", chestCm: null, lengthCm: null }] });
  eq(bySize.variantsOf(bySize.products[0]).map((v) => v.key), ["guard-tee||M", "guard-tee||L"], "live rows");
  eq(bySize.historicVariantsOf(bySize.products[0]).map((v) => v.key), ["guard-tee", "guard-tee||M", "guard-tee||L"], "order-screen rows");
});

await check("V11. a required option with nothing available disables ordering, with a reason: every colour off, or every size off", async () => {
  const sized = [{ label: "M", chestCm: null, lengthCm: null, available: false }];
  const none = await loadProducts({ colours: [{ label: "Black", available: false }], sizes: [{ label: "M", chestCm: null, lengthCm: null }] });
  eq(none.noChoiceReason(none.products[0]), "No colour is available at the moment.", "every colour off");
  const noSize = await loadProducts({ colours: [{ label: "Black" }], sizes: sized });
  eq(noSize.noChoiceReason(noSize.products[0]), "No size is available at the moment.", "every size off");
  const legacy = await loadProducts({ sizes: sized });
  eq(legacy.noChoiceReason(legacy.products[0]), "No size is available at the moment.", "an uncoloured product with every size off");
  const fine = await loadProducts({ colours: [{ label: "Black" }], sizes: [{ label: "M", chestCm: null, lengthCm: null }] });
  eq(fine.noChoiceReason(fine.products[0]), null, "something to choose: no reason");
  const plain = await loadProducts({});
  eq(plain.noChoiceReason(plain.products[0]), null, "a product with no options: no reason");
  /* The server agrees with the page: with every colour off, nothing can be ordered. */
  const entry = catalogueEntry("colour-tee");
  const was = entry.colours.map((c) => c.available);
  entry.colours.forEach((c) => (c.available = false));
  try {
    eq((await push(CT([{ slug: "colour-tee", qty: 1, colour: "Black", size: "M" }]))).status, 400, "refused with every colour off");
    eq(pushes.length, 0, "nothing pushed");
  } finally {
    entry.colours.forEach((c, i) => (c.available = was[i]));
  }
});

/* ================= the KSh 10 test shirt ================= */

await check("T1. THE TEST SHIRT IS KSh 10 AT THE SERVER: one shirt to Nairobi CBD pushes exactly 10, whatever the client says", async () => {
  const res = await push(CT([{ slug: "test-tshirt", qty: 1, colour: "Black", size: "M", price: 9999 }], { total: 1, amount: 1 }));
  eq(res.status, 200, "status");
  const body = await res.json();
  eq(body.total, 10, "total in the response");
  eq(pushes[0].Amount, 10, "amount sent to Daraja");
  eq((await record()).items[0].unitPrice, 10, "unit price recorded");
});

await check("T2. at stock 0 the test shirt is refused and nothing is pushed", async () => {
  TEST_TEE.stock = 0;
  try {
    const res = await push(CT([{ slug: "test-tshirt", qty: 1, colour: "Black", size: "M" }]));
    eq(res.status, 409, "status");
    eq(pushes.length, 0, "nothing pushed");
  } finally {
    TEST_TEE.stock = 5;
  }
});

await check("T3. products.ts: a test product is not listed even with photographs, and test must be a boolean", async () => {
  const withPhoto = { photos: [colourPhoto], photoKind: "render", test: true };
  const mod = await loadProducts(withPhoto);
  eq(mod.isListed(mod.products[0]), false, "a test product with a photograph is unlisted");
  eq(mod.listed.length, 0, "and absent from listed");
  eq(mod.testProducts.length, 1, "and in testProducts");
  const plain = await loadProducts({ photos: [colourPhoto], photoKind: "render" });
  eq(plain.isListed(plain.products[0]), true, "the same product without the flag is listed");
  await throwsFor({ test: "yes" }, "test must be true or false");
  await throwsFor({ sku: "lower case" }, "sku must be");
});

/* ================= pickup, and the deposit plan =================
 *
 * A pickup order is not asked where it is going, costs no delivery, and may be
 * paid in full or as a deposit of half. The deposit is a real payment through the
 * same push, callback and settle() as any other: `amount` on the record is the
 * deposit, so the callback's amount check needs no knowledge of plans.
 *
 * The plan is OFF while site.json pickup.till is null, and the shipped file has
 * it null. A case that needs the plan on sets the till on the substituted
 * site.json for its own length and puts it back. */

const SITE_PICKUP = globalThis.__site.pickup;
const PICKUP_ADDRESS = "Agro House, First floor, Room 20. Opposite Afya Centre.";
const TILL = "123456";

/* TWO values turn the plan on: the till and the policy on uncollected deposits. */
const SITE_AFTER = globalThis.__site.delivery.afterPayment;
const withTill = async (fn) => {
  globalThis.__site.pickup = { ...SITE_PICKUP, till: TILL };
  globalThis.__site.delivery.afterPayment = { ...SITE_AFTER, depositPolicy: "A deposit that is not collected is stated here." };
  try {
    await fn();
  } finally {
    globalThis.__site.pickup = SITE_PICKUP;
    globalThis.__site.delivery.afterPayment = SITE_AFTER;
  }
};

/* No county, area or landmark: a pickup order is not asked for them. */
const PICKUP_ORDER = (way, over = {}) => ({
  items: [{ slug: "crew-tee", qty: 2 }],
  name: "Amina Wanjiru",
  phone: "0712345678",
  way,
  ...over,
});

const settleVia = (amount, id = "ws_CO_TEST_1") => hit(callbackBody({ id, amount }));
const statusOf = async (reference, id = "ws_CO_TEST_1") => (await askStatus({ checkoutRequestId: id, reference })).json();

await check("K1. the shipped site.json has the pickup address, and no till: the deposit plan ships off", async () => {
  eq(SITE_PICKUP.address, PICKUP_ADDRESS, "pickup.address, exactly as written");
  eq(SITE_PICKUP.till, null, "pickup.till is null until the owner supplies it");
  eq(globalThis.__site.delivery.afterPayment.depositPolicy, null, "no refund or forfeit terms are stated");
});

await check("K2. pickup, paid in full: no county, area or landmark needed, fee 0, the full total is pushed", async () => {
  const res = await push(PICKUP_ORDER("pickup-full"));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1300, "2 x 650, nothing added for delivery");
  eq(Object.keys(await res.json()).sort(), ["checkoutRequestId", "reference", "total"], "the response is the one a delivery order gets");
  const stored = await record();
  eq([stored.mode, stored.plan, stored.amount, stored.amountPaid, stored.balanceDue], ["pickup", "full", 1300, 0, 0], "mode, plan, amount, amountPaid, balanceDue");
  eq(stored.delivery, { pickup: true, label: "Pickup", address: PICKUP_ADDRESS, fee: 0 }, "the stored delivery block says pickup and carries the fixed address");
  eq("till" in stored, false, "a full payment records no till");
});

await check("K3. pickup ignores a county, a fee, an address and a deposit figure the client sends", async () => {
  const res = await push(PICKUP_ORDER("pickup-full", {
    county: "mombasa", area: "Nyali", landmark: "Blue gate",
    fee: 0, delivery: { fee: 0 }, pickup: "Somewhere else, 1 Fake Road", address: "Somewhere else",
    deposit: 1, balance: 0, amount: 1, total: 1, mode: "delivery", plan: "deposit",
  }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 1300, "no Mombasa fee of 600, no client amount");
  const stored = await record();
  eq(stored.delivery, { pickup: true, label: "Pickup", address: PICKUP_ADDRESS, fee: 0 }, "the address is site.json's");
  eq([stored.mode, stored.plan], ["pickup", "full"], "mode and plan come from `way` alone");
  const text = JSON.stringify(stored);
  lacks(text, "Mombasa", "the county");
  lacks(text, "Nyali", "the area");
  lacks(text, "Blue gate", "the landmark");
  lacks(text, "Fake Road", "the client's pickup point");
});

await check("K4. delivery is unchanged: no `way` is delivery, and it still needs a county, an area and a landmark", async () => {
  const res = await push(ORDER);
  eq(res.status, 200, "status");
  const stored = await record();
  eq([stored.mode, stored.plan, stored.balanceDue, stored.amountPaid], ["delivery", "full", 0, 0], "recorded as delivery, full");
  resetAll();
  const bare = await push({ items: ORDER.items, name: ORDER.name, phone: ORDER.phone });
  eq(bare.status, 400, "a delivery order with no county is refused");
  eq((await bare.json()).field, "county", "the county is what is missing");
  eq(pushes.length, 0, "nothing was pushed");
  /* a delivery order cannot carry a deposit: `way: "delivery"` is full */
  resetAll();
  await withTill(async () => {
    await push({ ...ORDER, way: "delivery", plan: "deposit", deposit: 1 });
    eq(pushes[0].Amount, 1300, "plan is not read from the request");
  });
});

await check("K5. a way the shop does not offer is refused, whatever it is", async () => {
  for (const way of ["pickup", "deposit", "PICKUP-FULL", "", 7, ["pickup-full"], { x: 1 }, "__proto__", "constructor"]) {
    const res = await push(PICKUP_ORDER(way));
    eq(res.status, 400, `way ${JSON.stringify(way)}`);
    const body = await res.json();
    eq("field" in body, false, "no field is named: the checkout has no slot under the radios, so the message shows above the pay button");
    has(body.message, "0753 181 901", "and carries the shop number");
  }
  eq(pushes.length, 0, "nothing was pushed");
});

await check("K6. THE SWITCH: with pickup.till null the deposit plan is refused, says why, names a phone number, pushes nothing", async () => {
  const res = await push(PICKUP_ORDER("pickup-deposit"));
  eq(res.status, 400, "status");
  const body = await res.json();
  eq("field" in body, false, "no field named, so the cart shows it above the pay button");
  has(body.message, "Paying half now is not available yet", "what happened");
  has(body.message, "Pay the full amount now", "how to fix it");
  has(body.message, "0753 181 901", "the shop number");
  eq(pushes.length, 0, "nothing was pushed");
  eq([...kv.store.keys()].length, 0, "nothing was recorded");
  /* a till that is not five to seven digits is no till */
  for (const till of ["12 3456", "1234", "12345678", "abc123", 123456]) {
    globalThis.__site.pickup = { ...SITE_PICKUP, till };
    try {
      eq((await push(PICKUP_ORDER("pickup-deposit"))).status, 400, `till ${JSON.stringify(till)} is not a till`);
    } finally {
      globalThis.__site.pickup = SITE_PICKUP;
    }
  }
});

await check("K6b. a till with NO depositPolicy does not turn the plan on: two values are needed, and the refusal is the same one", async () => {
  globalThis.__site.pickup = { ...SITE_PICKUP, till: TILL };
  try {
    const res = await push(PICKUP_ORDER("pickup-deposit"));
    eq(res.status, 400, "status");
    has((await res.json()).message, "Paying half now is not available yet", "refused as if there were no till");
    eq(pushes.length, 0, "nothing was pushed");
  } finally {
    globalThis.__site.pickup = SITE_PICKUP;
  }
});

await check("K7. THE DEPOSIT: with a till, the phone is asked for ceil(total / 2), the rest is balanceDue, and the till is recorded", async () => {
  await withTill(async () => {
    const res = await push(PICKUP_ORDER("pickup-deposit"));
    eq(res.status, 200, "status");
    eq(pushes[0].Amount, 650, "half of 1,300 to Daraja");
    const body = await res.json();
    eq([body.total, body.deposit, body.balance], [1300, 650, 650], "total, deposit, balance in the response");
    const stored = await record();
    eq([stored.mode, stored.plan, stored.amount, stored.amountPaid, stored.balanceDue, stored.till], ["pickup", "deposit", 650, 0, 650, TILL], "the record");
    eq(stored.delivery.fee, 0, "pickup fee is 0");
  });
});

await check("K8. the deposit rounds UP, never below KSh 1, never above the total: 1,399 -> 700 + 699; 10 -> 5 + 5; 1 -> 1 + 0", async () => {
  await withTill(async () => {
    for (const [slug, total, deposit, balance] of [["tee-1399", 1399, 700, 699], ["ten-bob", 10, 5, 5], ["one-bob", 1, 1, 0]]) {
      resetAll();
      const res = await push(PICKUP_ORDER("pickup-deposit", { items: [{ slug, qty: 1 }] }));
      eq(res.status, 200, `${slug} status`);
      eq(pushes[0].Amount, deposit, `${slug} pushed`);
      const stored = await record();
      eq([stored.amount, stored.balanceDue, stored.amount + stored.balanceDue], [deposit, balance, total], `${slug} deposit + balance = total`);
    }
  });
});

await check("K9. a promo applies to the total BEFORE the deposit is halved, and no discount amount reaches a browser", async () => {
  await withTill(async () => {
    await seedPromo("ALEX10");
    const res = await push(PICKUP_ORDER("pickup-deposit", { items: [{ slug: "tee-1200", qty: 1 }], promo: "ALEX10" }));
    eq(res.status, 200, "status");
    /* 1,200 less 10 percent is 1,080; half of that is 540 */
    eq(pushes[0].Amount, 540, "half of the discounted total");
    const stored = await record();
    eq([stored.itemsSubtotal, stored.discountKsh, stored.amount, stored.balanceDue], [1200, 120, 540, 540], "the record");
    const body = JSON.stringify(await res.json());
    lacks(body, "120", "the discount");
    resetAll();
    await seedPromo("ALEX10");
    await push(PICKUP_ORDER("pickup-deposit", { items: [{ slug: "tee-1399", qty: 1 }], promo: "ALEX10" }));
    const odd = await record();
    const total = odd.itemsSubtotal - odd.discountKsh;
    eq([odd.amount, odd.balanceDue], [Math.ceil(total / 2), total - Math.ceil(total / 2)], "an odd discounted total halves up");
  });
});

await check("K10. the refusals are unchanged on a pickup order: a bad promo is the one identical error, a sold-out line is refused", async () => {
  await withTill(async () => {
    const res = await push(PICKUP_ORDER("pickup-deposit", { items: [{ slug: "tee-1200", qty: 1 }], promo: "NOSUCH" }));
    eq(res.status, 400, "status");
    const body = await res.json();
    eq(body.field, "promo", "field");
    has(body.message, "That promo code is not valid or has ended", "the one error");
    has(body.message, "Nothing has been charged", "what did not happen");
    eq(pushes.length, 0, "nothing was pushed");
    const out = await push(PICKUP_ORDER("pickup-full", { items: [{ slug: "faith-hoodie", qty: 1 }] }));
    eq(out.status, 409, "a sold-out line is refused for pickup too");
  });
});

await check("K11. a deposit order is marked paid only by the callback, for the DEPOSIT: the whole total is refused as a mismatch", async () => {
  await withTill(async () => {
    const ref = (await (await push(PICKUP_ORDER("pickup-deposit"))).json()).reference;
    eq((await record()).status, "pending", "an accepted prompt is not a payment");
    eq((await settleVia(1300)).status, 200, "the callback is acknowledged");
    const flagged = await record();
    eq(flagged.status, "mismatch", "the whole total is not the deposit");
    eq(flagged.claimedAmount, 1300, "what was claimed");
    eq(flagged.amountPaid, 0, "nothing arrived");
    eq(soldKeys().length, 0, "no sale recorded");
    eq((await statusOf(ref)).status, "mismatch", "and the status endpoint agrees");
  });
});

await check("K12. a deposit callback with the right amount settles once: amountPaid is the deposit, the balance stays owing, replays change nothing", async () => {
  await withTill(async () => {
    const ref = (await (await push(PICKUP_ORDER("pickup-deposit"))).json()).reference;
    await settleVia(650);
    const paid = await record();
    eq([paid.status, paid.amount, paid.amountPaid, paid.balanceDue], ["paid", 650, 650, 650], "status, amount, amountPaid, balanceDue");
    const canonical = JSON.stringify(paid);
    await settleVia(650);
    await settleVia(1);
    eq(JSON.stringify(await record()), canonical, "replays, even with another amount, change nothing");
    eq((await kv.get(`ref:${ref}`, "json")).status, "paid", "the buyer's copy is paid too");
  });
});

await check("K13. a deposit order writes its stock marker once, and its promo-use marker once, when the deposit is paid", async () => {
  await withTill(async () => {
    await seedPromo("ALEX10");
    await push(PICKUP_ORDER("pickup-deposit", { items: [{ slug: "tee-1200", qty: 2 }], promo: "ALEX10" }));
    eq(soldKeys().length, 0, "no sale before payment");
    eq(markers("ALEX10").length, 0, "no promo use before payment");
    await settleVia(1080);
    eq(soldKeys("tee-1200").length, 1, "one sale marker");
    eq(markers("ALEX10").length, 1, "one promo-use marker");
    const once = [...soldKeys(), ...markers("ALEX10")];
    await settleVia(1080);
    eq([...soldKeys(), ...markers("ALEX10")], once, "a retried callback writes nothing new");
  });
});

await check("K14. the status answer for a deposit order: the total, the deposit, the balance, the till and the address as RECORDED, and no delivery line", async () => {
  await withTill(async () => {
    const ref = (await (await push(PICKUP_ORDER("pickup-deposit"))).json()).reference;
    await settleVia(650);
    const answer = await statusOf(ref);
    eq(answer.status, "paid", "status");
    eq(answer.breakdown, {
      pickup: PICKUP_ADDRESS,
      subtotal: "KSh 1,300",
      total: "KSh 1,300",
      deposit: "KSh 650",
      balance: "KSh 650",
      till: TILL,
    }, "breakdown");
    /* the shop changes its till afterwards: an old order still says what its buyer was told */
    globalThis.__site.pickup = { ...SITE_PICKUP, till: "999999" };
    eq((await statusOf(ref)).breakdown.till, TILL, "the till on the record, not today's");
  });
});

await check("K15. the status answer for a pickup order paid in full has the address and no delivery line, deposit or balance", async () => {
  const ref = (await (await push(PICKUP_ORDER("pickup-full"))).json()).reference;
  await settleVia(1300);
  const answer = await statusOf(ref);
  eq(answer.breakdown, { pickup: PICKUP_ADDRESS, subtotal: "KSh 1,300", total: "KSh 1,300" }, "breakdown");
});

await check("K16. an order record written BEFORE pickup (no mode, plan, amountPaid or balanceDue) still settles and reads as delivery, in full", async () => {
  const ref = (await (await push(ORDER)).json()).reference;
  for (const key of ["ws_CO_TEST_1", `ref:${ref}`]) {
    const old = await kv.get(key, "json");
    for (const field of ["mode", "plan", "amountPaid", "balanceDue"]) delete old[field];
    await kv.put(key, JSON.stringify(old));
  }
  eq((await settleVia(1300)).status, 200, "the callback is acknowledged");
  eq((await record()).status, "paid", "settled");
  eq((await statusOf(ref)).breakdown, { fee: "Free", subtotal: "KSh 1,300", total: "KSh 1,300" }, "the same three lines it always had");
  const amounts = await load("_amounts.js");
  eq(amounts.planOf({ amount: 1300 }), { mode: "delivery", owing: false, balanceDue: 0, deposit: 1300, total: 1300, till: null, address: null }, "a bare old record reads as delivery, full");
});

await check("K17. the promo preview prices a pickup with no delivery fee, whatever county comes with it", async () => {
  await seedPromo("ALEX10");
  const body = (way) => ({ promo: "ALEX10", lines: basket("tee-1200", 1), county: "mombasa", ...(way ? { way } : {}) });
  eq((await (await checkPromo(body())).json()).total, 1080 + 600, "delivery to Mombasa still adds its fee");
  eq((await (await checkPromo(body("pickup-full"))).json()).total, 1080, "pickup adds none");
  eq((await (await checkPromo(body("pickup-deposit"))).json()).total, 1080, "and the preview is the ORDER's total, not the deposit");
  const nothing = await (await checkPromo({ promo: "ALEX10", lines: basket("tee-1200", 1), way: "pickup-full" })).json();
  eq(nothing.total, 1080, "a pickup preview needs no county");
});

/* ================= the cart, run as shipped, against a stand-in page =================
   cart.ts has no imports, so Node strips its types and it runs with the few
   things it touches handed in. The row keys are the ones products.ts renders. */

const cartSource = stripTypeScriptTypes(readFileSync(join(ROOT, "src", "scripts", "cart.ts"), "utf8"));
const SIZES = [{ label: "M", chestCm: null, lengthCm: null }, { label: "L", chestCm: null, lengthCm: null }];
const OLD_KEY = "momentaura.order.v1";

/* `extra` hands the page the browser things the Meta pixel code touches. With none
   the page is a development machine: not the production host, so no pixel loads
   and every existing case above is unchanged.
     host    location.hostname           px    body[data-px]       gpc   Global Privacy Control
     add     extra [data-add] dataset    disk  extra localStorage entries
     fetchFn replaces the stub fetch     path / search  the page address
     rowData extra dataset on every row, for a test product marker */
function runCart(stored, keys, extra = {}) {
  const heard = new Map();
  const appended = [];
  const replaced = [];
  const memory = extra.session ?? new Map();
  const node = (name, extra = {}) => ({
    hidden: false, textContent: "", value: "", dataset: {}, ...extra,
    querySelector: () => null,
    getAttribute: () => null,
    setAttribute() {},
    removeAttribute() {},
    focus() {},
    addEventListener: (type, handler) => heard.set(`${name}:${type}`, handler),
  });
  const rows = keys.map((key) => node(key, { hidden: true, dataset: { key, price: "1000", stock: "20", name: "Guard tee", ...(extra.rowData ?? {}) } }));
  const found = {
    "[data-order-empty]": node("empty"),
    "[data-order-live]": node("live", { hidden: true }),
    "[data-add]": node("add", { dataset: { slug: "guard-tee", stock: "20", ...(extra.add ?? {}) } }),
    "[data-field=size]": node("size"),
    "[data-checkout-form]": node("form"),
    "[data-checkout-submit]": node("submit", { dataset: { busy: "Sending", pay: "Pay" } }),
    ...(extra.found ?? {}),
  };
  const disk = new Map([...(stored === null ? [] : [[OLD_KEY, stored]]), ...Object.entries(extra.disk ?? {})]);
  const sent = [];
  const self = { requestIdleCallback: (run) => run() };
  new Function("document", "localStorage", "self", "fetch", "FormData", "location", "navigator", "history", "sessionStorage", cartSource)(
    {
      body: { dataset: extra.px ? { px: extra.px } : {} },
      head: { append: (el) => appended.push(el) },
      createElement: () => ({}),
      querySelector: (s) => found[s] ?? null,
      querySelectorAll: (s) => (s === "[data-line]" ? rows : []),
    },
    { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) },
    self,
    extra.fetchFn ??
      (async (url, init) => {
        sent.push(JSON.parse(init.body));
        return { status: 400, json: async () => ({ message: "stop here" }) };
      }),
    class { *[Symbol.iterator]() {} },
    { hostname: extra.host ?? "localhost", pathname: extra.path ?? "/", search: extra.search ?? "" },
    { globalPrivacyControl: extra.gpc === true },
    { replaceState: (...args) => replaced.push(args) },
    { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
  );
  /* What the pixel was told, in order: fbq queues every call until fbevents.js
     arrives, and nothing here ever loads it. */
  const pixel = () => (self.fbq ? Array.from(self.fbq.queue, (call) => Array.from(call)) : null);
  return { rows, found, heard, sent, appended, replaced, memory, pixel, stored: () => JSON.parse(disk.get(OLD_KEY) ?? "{}") };
}

const liveKeys = async () => {
  const mod = await loadProducts({ sizes: SIZES });
  return mod.variantsOf(mod.products[0]).map((v) => v.key);
};

/* ---- the Meta pixel, as the cart loads and feeds it ---- */
const PROD = "momentaurastores.co.ke";
const PIXEL_ID = "2696447847461215";
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

await check("PX1. on the production host the pixel loads from the cart, switches automatic setup off, and reports PageView and ViewContent", async () => {
  const page = runCart(null, ["guard-tee"], { host: PROD, px: PIXEL_ID, add: { price: "1000" }, found: { "[data-checkout-form]": null } });
  eq(page.appended.map((s) => s.src), ["https://connect.facebook.net/en_US/fbevents.js"], "one external script, appended by the cart");
  eq(page.pixel(), [
    ["set", "autoConfig", false, PIXEL_ID],
    ["init", PIXEL_ID],
    ["track", "PageView"],
    ["track", "ViewContent", { content_ids: ["guard-tee"], content_type: "product", value: 1000, currency: "KES" }, { eventID: undefined }],
  ], "calls, in order");
});

await check("PX2. the pixel never loads off the production host, with Global Privacy Control, or without body[data-px]", async () => {
  for (const [label, extra] of [
    ["a preview or dev host", { host: "momentaura.pages.dev", px: PIXEL_ID }],
    ["Global Privacy Control", { host: PROD, px: PIXEL_ID, gpc: true }],
    ["a page with no data-px (a test product, /track)", { host: PROD }],
  ]) {
    const page = runCart(null, ["guard-tee"], { add: { price: "1000" }, ...extra });
    eq([page.pixel(), page.appended.length], [null, 0], label);
  }
});

await check("PX3. AddToCart carries the slug, price and currency, and nothing about the buyer", async () => {
  const page = runCart(null, ["guard-tee||M"], { host: PROD, px: PIXEL_ID, add: { price: "1000" } });
  page.found["[data-field=size]"].value = "M";
  page.heard.get("add:click")({ preventDefault() {} });
  const added = page.pixel().filter((call) => call[1] === "AddToCart");
  eq(added, [["track", "AddToCart", { content_ids: ["guard-tee"], content_type: "product", value: 1000, currency: "KES" }, { eventID: undefined }]], "one AddToCart");
});

await check("PX7. checkout reports InitiateCheckout once, and nothing when the order holds a test product", async () => {
  const live = runCart('{"guard-tee":1}', ["guard-tee"], { host: PROD, px: PIXEL_ID, found: { "[data-add]": null } });
  const test = runCart('{"guard-tee":1}', ["guard-tee"], { host: PROD, px: PIXEL_ID, found: { "[data-add]": null }, rowData: { test: "true" } });
  eq([live, test].map((p) => p.pixel().filter((c) => c[1] === "InitiateCheckout").length), [1, 0], "InitiateCheckout per page");
});

const placedFor = (reference) => JSON.stringify({ reference, checkoutRequestId: "ws_CO_1", items: [{ slug: "guard-tee", qty: 1 }] });
const paidFetch = (total) => async () => ({ status: 200, json: async () => ({ status: "paid", reference: "MA-ABCD-EFGH", breakdown: total ? { total } : {} }) });
const confirmation = (extra = {}) => ({
  host: PROD,
  px: PIXEL_ID,
  path: "/order-received",
  search: "?ref=MA-ABCD-EFGH",
  disk: { "momentaura.placed.v1": placedFor("MA-ABCD-EFGH") },
  found: { "[data-received]": { hidden: true, textContent: "", dataset: {}, querySelector: () => null }, "[data-received-none]": { hidden: false, textContent: "", dataset: {}, querySelector: () => null } },
  fetchFn: paidFetch("KSh 1,300"),
  ...extra,
});

await check("PX4. a paid order reports one Purchase, valued at the order total, with no PageView and no reference left in the address", async () => {
  const page = runCart(null, ["guard-tee"], confirmation());
  await settle();
  const calls = page.pixel();
  eq(calls.some((c) => c[1] === "PageView"), false, "no PageView on the confirmation");
  eq(calls.filter((c) => c[1] === "Purchase"), [["track", "Purchase", { value: 1300, currency: "KES" }, { eventID: "MA-ABCD-EFGH" }]], "one Purchase");
  eq(page.replaced, [[null, "", "/order-received"]], "the address is rewritten to the path alone, before anything is reported");
});

await check("PX5. a refresh of the confirmation does not report the same sale twice", async () => {
  const session = new Map();
  const first = runCart(null, ["guard-tee"], confirmation({ session }));
  await settle();
  const second = runCart(null, ["guard-tee"], confirmation({ session }));
  await settle();
  eq([first, second].map((p) => p.pixel().filter((c) => c[1] === "Purchase").length), [1, 0], "Purchases per load");
});

await check("PX6. no Purchase for a test product, an unpaid order, or a paid order with no total", async () => {
  const testRow = runCart(null, ["guard-tee"], confirmation({ rowData: { test: "true" } }));
  const pending = runCart(null, ["guard-tee"], confirmation({ fetchFn: async () => ({ status: 200, json: async () => ({ status: "failed", breakdown: { total: "KSh 1,300" } }) }) }));
  const noTotal = runCart(null, ["guard-tee"], confirmation({ fetchFn: paidFetch(null) }));
  await settle();
  eq([testRow, pending, noTotal].map((p) => p.pixel().filter((c) => c[1] === "Purchase").length), [0, 0, 0], "Purchases");
});

await check("AN OLD-FORMAT KEY IS DROPPED ON /order WITHOUT THROWING, and the rest of the order still shows", async () => {
  const page = runCart('{"guard-tee":2,"guard-tee||M":1}', await liveKeys());
  eq(page.stored(), { "guard-tee||M": 1 }, "the slug-only line is gone from storage");
  eq(page.rows.map((r) => r.hidden), [false, true], "the sized line shows");
  eq([page.found["[data-order-empty]"].hidden, page.found["[data-order-live]"].hidden], [true, false], "the order is live");
});

await check("an order holding only an old-format key ends as the empty state", async () => {
  const page = runCart('{"guard-tee":2}', await liveKeys());
  eq(page.stored(), {}, "dropped");
  eq([page.found["[data-order-empty]"].hidden, page.found["[data-order-live]"].hidden], [false, true], "empty state");
});

await check("A CART HOLDING A REMOVED PRODUCT (tee-chest-logo) DISCARDS THAT LINE ON /order AND KEEPS THE REST", async () => {
  /* The page renders a row per product in the catalogue, so a removed product
     has no row, and a key with no row is dropped. Both key shapes a stale cart
     could hold: the slug alone, and slug|colour|size. */
  const stale = '{"tee-chest-logo":1,"tee-chest-logo|Black|M":2,"guard-tee||M":1}';
  const page = runCart(stale, await liveKeys());
  eq(page.stored(), { "guard-tee||M": 1 }, "only the line that still exists is kept");
  eq(page.rows.map((r) => r.hidden), [false, true], "the surviving line shows");
  const only = runCart('{"tee-chest-logo|Black|M":2}', await liveKeys());
  eq(only.stored(), {}, "nothing left");
  eq([only.found["[data-order-empty]"].hidden, only.found["[data-order-live]"].hidden], [false, true], "empty state, no throw");
});

await check("A NO-COLOUR SIZE PICKED ON THE PRODUCT PAGE REACHES THE ORDER RECORD", async () => {
  const keys = await liveKeys();
  const page = runCart(null, keys);
  page.found["[data-field=size]"].value = "L";
  page.heard.get("add:click")({ preventDefault() {} });
  eq(page.stored(), { "guard-tee||L": 1 }, "the size is on the stored line");
  await page.heard.get("form:submit")({ preventDefault() {} });
  eq(page.sent[0].items, [{ slug: "guard-tee", qty: 1, colour: "", size: "L" }], "what checkout posts");
  /* The same item, under the fixture the server prices from. */
  const res = await push({ ...ORDER, items: page.sent[0].items.map((item) => ({ ...item, slug: "sized-tee" })) });
  eq(res.status, 200, "the server takes it");
  eq((await record()).items, [{ slug: "sized-tee", qty: 1, size: "L", name: "Sized tee", unitPrice: 900 }], "the record carries the size");
});

/* ================= the four white tees, each offering five colours =================
   tee-white-line-art-face, tee-white-yellow-hands, tee-white-woman-with-drink and tee-white-three-cats, read from THE SHIPPED CATALOGUE
   (stock 20 each, as shipped), so a change to their colours or sizes in products.json
   that the order path does not accept fails here. Nothing in functions/ was edited for
   this: these cases prove the existing code does the job. */

const WHITE_TEES = ["tee-white-line-art-face", "tee-white-yellow-hands", "tee-white-woman-with-drink", "tee-white-three-cats"].map((slug) => {
  const p = SHIPPED.find((x) => x.slug === slug);
  if (!p) throw new Error(`products.json has no ${slug}`);
  return p;
});
const FIVE = ["White", "Black", "Blue", "Red", "Grey"];
/* How many pictures of its own each tee's Black has. No other colour has any. */
const BLACK_PICTURES = { "tee-white-line-art-face": 4, "tee-white-yellow-hands": 1, "tee-white-woman-with-drink": 1, "tee-white-three-cats": 0 };

await check("W1. the shipped colours are exactly White, Black, Blue, Red and Grey, all on, only Black ever has pictures, and stock is one figure with no per-colour split", async () => {
  for (const p of WHITE_TEES) {
    eq(p.colours.map((c) => [c.label, c.available, c.photos?.length ?? 0]), FIVE.map((label) => [label, true, label === "Black" ? BLACK_PICTURES[p.slug] : 0]), `${p.slug} colours`);
    eq(p.stock, 20, `${p.slug} stock is one figure`);
    eq(JSON.stringify(p).includes("stockByColour"), false, "no per-colour stock field");
  }
});

await check("W2. each white tee is orderable in all five colours, priced by the catalogue, with the colour on the record", async () => {
  for (const p of WHITE_TEES) {
    for (const colour of FIVE) {
      resetAll();
      const res = await push(CT([{ slug: p.slug, qty: 1, colour, size: "Regular M" }]));
      eq(res.status, 200, `${p.slug} ${colour}: ${await res.clone().text()}`);
      eq(pushes[0].Amount, p.price, "the catalogue price");
      eq((await record()).items, [{ slug: p.slug, qty: 1, colour, size: "Regular M", name: p.name, unitPrice: p.price }], "the line on the record");
    }
  }
});

await check("W3. a colour the tee does not list is refused; no colour is refused with \"Choose a colour\"; a stale slug-only or size-only line is refused", async () => {
  for (const p of WHITE_TEES) {
    resetAll();
    for (const colour of ["Pink", ""]) {
      eq((await push(CT([{ slug: p.slug, qty: 1, colour, size: "Regular M" }]))).status, 400, `${p.slug} colour ${JSON.stringify(colour)}`);
    }
    const none = await push(CT([{ slug: p.slug, qty: 1, size: "Regular M" }]));
    eq(none.status, 400, "no colour");
    has(await none.text(), `Choose a colour for the ${p.name}.`, "the existing message");
    eq((await push(CT([{ slug: p.slug, qty: 1 }]))).status, 400, "the slug alone, a stale cart line");
    eq(pushes.length, 0, "nothing pushed, so nothing priced");
  }
});

/* Every tee has colours, so the colourless case runs on the test-item-c fixture:
   no colour list and no sizes. */
await check("W4. a product with no colour list still refuses a colour and still takes a plain order", async () => {
  const p = OPEN_ITEMS.find((x) => x.slug === "test-item-c");
  eq([p.colours, p.sizes?.length ?? 0], [undefined, 0], `${p.slug} has no colour and no size`);
  eq((await push(CT([{ slug: p.slug, qty: 1, colour: "Black" }]))).status, 400, `${p.slug} refuses Black`);
  eq(pushes.length, 0, "nothing pushed");
  resetAll();
  eq((await push(CT([{ slug: p.slug, qty: 1 }]))).status, 200, `${p.slug} takes a plain order`);
  eq((await record()).items, [{ slug: p.slug, qty: 1, name: p.name, unitPrice: p.price }], "the line on the record, with no colour key");
});

await check("W5. /order and /order-received: a stale slug-only cart line is dropped without throwing, and the confirmation still has a row for each colour", async () => {
  globalThis.__products = SHIPPED;
  const mod = await import(`${pathToFileURL(join(tsDir, "products.ts")).href}?n=${tsLoads++}`);
  for (const slug of WHITE_TEES.map((p) => p.slug)) {
    const product = mod.products.find((p) => p.slug === slug);
    const live = mod.variantsOf(product).map((v) => v.key);
    eq(live.includes(slug), false, "the order page has no slug-only row");
    eq(live.includes(`${slug}|Black|Regular M`) && live.includes(`${slug}|White|Regular M`), true, "rows for both colours");
    const history = mod.historicVariantsOf(product).map((v) => v.key);
    eq(history.includes(`${slug}|Black|Oversized XL`) && history.includes(`${slug}|White|Oversized XL`), true, "the confirmation can draw every colour and size");
    const page = runCart(JSON.stringify({ [slug]: 2, [`${slug}|Black|Regular M`]: 1 }), live);
    eq(page.stored(), { [`${slug}|Black|Regular M`]: 1 }, "the stale line is gone and the Black line kept");
    const only = runCart(JSON.stringify({ [slug]: 2 }), live);
    eq(only.stored(), {}, "a cart holding only the stale line ends empty");
  }
});

/* ================= Regular and Oversized fit: the fit rides inside the size label =================
   All nine shipped tees, as shipped. The server matches the label exactly against
   products.json, so a fit needs no code on the order path; these cases prove it. */

const NINE_TEES = ["tee-do-i-look-like-i-care", "tee-trust-gods-plan", "tee-trust-no-one", "tee-kwani-mi-hudo", "tee-lion-back-print",
  "tee-white-woman-with-drink", "tee-white-three-cats", "tee-white-line-art-face", "tee-white-yellow-hands"].map((slug) => SHIPPED.find((p) => p.slug === slug));
const FIT_LABELS = ["Regular S", "Regular M", "Regular L", "Regular XL", "Oversized S", "Oversized M", "Oversized L", "Oversized XL"];
const colourOf = (p) => (p.colours ? p.colours.find((c) => c.available !== false).label : undefined);
const lineOf = (p, size, qty = 1) => ({ slug: p.slug, qty, ...(colourOf(p) ? { colour: colourOf(p) } : {}), size });

await check("X1. every tee lists the eight fit labels first and live, then S, M, L and XL withdrawn, with no measurement, price or stock touched", async () => {
  for (const p of NINE_TEES) {
    eq(p.sizes.map((s) => s.label), [...FIT_LABELS, "S", "M", "L", "XL"], `${p.slug} size order`);
    eq(p.sizes.slice(0, 8).every((s) => s.available !== false && s.chestCm === null && s.lengthCm === null), true, "eight live, unmeasured");
    eq(p.sizes.slice(8).every((s) => s.available === false), true, "the old four withdrawn, not deleted");
    eq(p.stock, 20, "one figure of 20");
  }
});

await check("X2. every fit label orders: Regular M and Oversized M of one tee and colour are two lines, both priced from the catalogue", async () => {
  for (const p of NINE_TEES) {
    for (const size of FIT_LABELS) {
      resetAll();
      eq((await push(CT([lineOf(p, size)]))).status, 200, `${p.slug} ${size}`);
      eq(pushes[0].Amount, p.price, "the catalogue price");
    }
    resetAll();
    eq((await push(CT([lineOf(p, "Regular M"), lineOf(p, "Oversized M")]))).status, 200, `${p.slug} two fits, two lines`);
    eq(pushes[0].Amount, p.price * 2, "both lines priced");
    eq((await record()).items.map((i) => i.size), ["Regular M", "Oversized M"], "two lines on the record, each with its full size label");
  }
});

await check("X3. the withdrawn S, M, L, XL and typos are refused with \"Choose a size\"; a stale old-label line is never priced", async () => {
  for (const p of NINE_TEES) {
    resetAll();
    for (const size of ["S", "M", "L", "XL", "Oversize M", "M Oversized", "regular m", "Regular", "Oversized  M", "Regular|M", ""]) {
      const res = await push(CT([lineOf(p, size)]));
      eq(res.status, 400, `${p.slug} ${JSON.stringify(size)}`);
    }
    const none = await push(CT([{ ...lineOf(p, "Regular M"), size: undefined }]));
    eq(none.status, 400, "no size");
    has((await none.json()).message, `Choose a size for the ${p.name}.`, "the existing message");
    eq(pushes.length, 0, "nothing pushed, so nothing priced");
  }
});

await check("X4. colours still required where the tee has them, and still refused where it has none", async () => {
  for (const p of NINE_TEES) {
    resetAll();
    if (p.colours) {
      eq((await push(CT([{ slug: p.slug, qty: 1, size: "Regular M" }]))).status, 400, `${p.slug} needs a colour`);
    } else {
      eq((await push(CT([{ slug: p.slug, qty: 1, colour: "Black", size: "Regular M" }]))).status, 400, `${p.slug} takes no colour`);
    }
  }
});

await check("X5. STOCK IS NOT SPLIT BY FIT: twenty across four colour, fit and size lines is accepted, twenty-one is refused", async () => {
  const p = NINE_TEES.find((t) => t.slug === "tee-trust-no-one");
  const mix = (a, b, c, d) => [
    { slug: p.slug, qty: a, colour: "Black", size: "Regular M" },
    { slug: p.slug, qty: b, colour: "Black", size: "Oversized M" },
    { slug: p.slug, qty: c, colour: "Red", size: "Regular L" },
    { slug: p.slug, qty: d, colour: "Grey", size: "Oversized XL" },
  ];
  resetAll();
  eq((await push(CT(mix(5, 5, 5, 5)))).status, 200, "20 in all");
  resetAll();
  const over = await push(CT(mix(5, 5, 5, 6)));
  eq(over.status, 409, "21 in all");
  has((await over.json()).message, "only 20 of the", "the one figure");
  eq(pushes.length, 0, "nothing pushed");
});

await check("X6. /order and /order-received: eight live rows per colour, the withdrawn four only on the confirmation, and an old-label cart line is dropped without throwing", async () => {
  globalThis.__products = SHIPPED;
  const mod = await import(`${pathToFileURL(join(tsDir, "products.ts")).href}?n=${tsLoads++}`);
  for (const slug of NINE_TEES.map((p) => p.slug)) {
    const product = mod.products.find((p) => p.slug === slug);
    const shades = product.colours ? product.colours.filter((c) => c.available !== false).length : 1;
    const live = mod.variantsOf(product).map((v) => v.key);
    eq(live.length, 8 * shades, `${slug} live rows`);
    eq(live.some((k) => /\|(S|M|L|XL)$/.test(k)), false, "no withdrawn row on /order");
    const history = mod.historicVariantsOf(product).map((v) => v.key);
    eq(history.some((k) => k.endsWith("|XL") || k.endsWith("||XL")), true, "the old XL still has a row on /track and /order-received");
    eq(history.length >= live.length + 4, true, "the withdrawn four are there as history");
    const shown = mod.historicVariantsOf(product).find((v) => v.size === "Oversized M");
    has(shown.label, "Oversized fit, Medium (M)", "the full size label, in the long form");
    const stale = product.colours ? `${slug}|${colourOf(product)}|S` : `${slug}||S`;
    const page = runCart(JSON.stringify({ [stale]: 2 }), live);
    eq(page.stored(), {}, "an old-label line is dropped and the cart ends empty");
  }
});

/* ================= the three KSh 5 test items ================= */

const ONE_OF_EACH = [
  { slug: "test-item-a", qty: 1, colour: "Black", size: "Oversized M" },
  { slug: "test-item-b", qty: 1, colour: "Black" },
  { slug: "test-item-c", qty: 1 },
];
/* The one rule about the shipped data: a test product is never left open. The
   shop ships none today, so the self-test is what shows the guard still bites. */
const assertTestProductsClosed = (data) =>
  eq(data.filter((p) => p.test === true && p.stock !== 0).map((p) => p.slug), [], "test products with stock other than 0");

await check("TI1 self-test. the guard FAILS on a test: true product with stock 1, and passes it at stock 0", async () => {
  const other = { slug: "real-tee", stock: 20 };
  let refusal = null;
  try {
    assertTestProductsClosed([other, { slug: "left-open", test: true, stock: 1 }]);
  } catch (error) {
    refusal = error.message;
  }
  console.log(`        | guard on the stock 1 fixture: ${refusal ?? "no failure"}`);
  has(refusal ?? "", "left-open", "the guard fails and names the product");
  assertTestProductsClosed([other, { slug: "left-open", test: true, stock: 0 }]);
});

await check("TI1. every shipped test: true product has stock 0", async () => {
  assertTestProductsClosed(SHIPPED);
});

await check("TI2. ONE OF EACH to Nairobi CBD pushes exactly 15, priced by the server whatever the client says", async () => {
  const res = await push(CT(ONE_OF_EACH.map((line) => ({ ...line, price: 9999 })), { total: 1, amount: 1 }));
  eq(res.status, 200, "status");
  eq((await res.json()).total, 15, "total in the response");
  eq(pushes[0].Amount, 15, "amount sent to Daraja");
  eq((await record()).items.map((i) => [i.slug, i.unitPrice]), [["test-item-a", 5], ["test-item-b", 5], ["test-item-c", 5]], "three lines at 5");
});

await check("TI3. one of each to Nairobi outside the CBD pushes 15 plus the 200 fee", async () => {
  const res = await push(CT(ONE_OF_EACH, { county: "nairobi-outside-cbd" }));
  eq(res.status, 200, "status");
  eq(pushes[0].Amount, 215, "amount sent to Daraja");
});

await check("TI4. the alert for that order names each line in its own shape, with a link to each product", async () => {
  await push(CT(ONE_OF_EACH));
  const { formatAlertMessage } = await load("_alert.js");
  const text = formatAlertMessage(await record(), { SITE_ORIGIN: ORIGIN });
  console.log(text.replace(/^/gm, "        | "));
  has(
    text,
    [
      "1x Test item A (Black, Oversized M)",
      `Product: ${ORIGIN}/products/test-item-a/`,
      "1x Test item B (Black)",
      `Product: ${ORIGIN}/products/test-item-b/`,
      "1x Test item C",
      `Product: ${ORIGIN}/products/test-item-c/`,
    ].join("\n"),
    "the three item lines and their links",
  );
  has(text, "KSh 15", "the total");
});

await check("TI5. at stock 0 the same basket is refused and nothing is pushed", async () => {
  OPEN_ITEMS.forEach((item) => (item.stock = 0));
  try {
    const res = await push(CT(ONE_OF_EACH));
    eq(res.status, 409, "status");
    eq(pushes.length, 0, "nothing pushed");
  } finally {
    OPEN_ITEMS.forEach((item) => (item.stock = 5));
  }
});

/* ---------- report ---------- */

console.log("");
if (failures.length) {
  console.error(`  ${failures.length} failure(s), ${passed} passed:\n`);
  for (const f of failures) console.error(`    ${f}`);
  console.error("");
  process.exit(1);
}

console.log(`  ${passed} checks pass.\n`);
