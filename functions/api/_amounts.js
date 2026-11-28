/* What an order cost, AS IT WAS RECORDED.
 *
 * Read off the stored order, never recomputed from today's catalogue or fee
 * table, because a buyer looking at an order is checking what they were asked
 * to pay, not what the same basket would cost now. A fee changed in site.json
 * after the order was placed must not reach a screen that describes that order.
 *
 * Two readers: /api/track, which adds county and area for a buyer recognising
 * their own order, and /api/mpesa/status, which /order-received polls and which
 * sends these and nothing else. One copy, so the confirmation and the lookup
 * cannot disagree about what one order cost.
 *
 * The three amounts are already formatted, so the page puts each value straight
 * into its slot with textContent and the cart carries no formatting for it. A key
 * that is absent hides its line, which is how an order placed before delivery
 * fees existed shows a total and nothing it does not have.
 *
 * An order that used a promo code adds one more key, promoCode, a string. An order
 * without a code has none. The discount is NEVER among them, whatever the stored
 * order holds: see the end of amounts().
 */

/* Matches price() in src/lib/products.ts and money() in the cart: integer KSh,
 * en-KE grouping. A third copy, because this side of the wire cannot import
 * either; the format is one line and the comment is the link between them. */
const money = (value) => `KSh ${value.toLocaleString("en-KE")}`;

/* How an order was received and paid for, read off the stored record.
 *
 * ONE READER, because four surfaces ask (the status answer, /api/track, the alert
 * and the admin page) and a record written before pickup existed has none of the
 * fields. It carries no `mode`, `plan` or `balanceDue`, and reads as delivery,
 * paid in full, nothing owed. Nothing may throw or print "undefined" on one.
 *
 * `owing` is the one test for "this is a deposit order": a deposit PLAN with a
 * balance still to collect. A plan of "deposit" on an order of KSh 1 has a
 * deposit of 1 and a balance of 0, so the whole total did arrive and it reads as
 * paid in full. The word "paid" on its own only ever means the whole total.
 *
 * `amount` is what the phone was asked for, so the ORDER's total is amount plus
 * what is owed. For a full order that is `amount`, as it always was. */
export function planOf(record) {
  const pickup = record.mode === "pickup";
  const balanceDue = pickup && record.plan === "deposit" && Number.isInteger(record.balanceDue) && record.balanceDue > 0 ? record.balanceDue : 0;
  const amount = Number.isInteger(record.amount) ? record.amount : 0;
  return {
    mode: pickup ? "pickup" : "delivery",
    owing: balanceDue > 0,
    balanceDue,
    deposit: amount,
    total: amount + balanceDue,
    till: typeof record.till === "string" && record.till ? record.till : null,
    address: pickup && typeof record.delivery?.address === "string" && record.delivery.address ? record.delivery.address : null,
  };
}

export function amounts(record) {
  const out = {};
  const plan = planOf(record);
  const fee = record.delivery && record.delivery.fee;
  /* A pickup order has no delivery line. It has the place it is collected from,
   * as it was recorded, and for a deposit order the deposit, the balance and the
   * till the balance goes to. All four are the stored record's, never today's
   * site.json: a till changed later must not change what an old buyer was told. */
  if (plan.mode === "pickup") {
    if (plan.address !== null) out.pickup = plan.address;
  } else if (Number.isInteger(fee)) out.fee = fee === 0 ? "Free" : money(fee);
  if (Number.isInteger(record.subtotal)) out.subtotal = money(record.subtotal);
  if (Number.isInteger(record.amount)) out.total = money(plan.total);
  if (plan.owing) {
    out.deposit = money(plan.deposit);
    out.balance = money(plan.balanceDue);
    if (plan.till !== null) out.till = plan.till;
  }

  /* The code, as the order recorded it — never looked up again. Present only on
   * an order that used one, so an order without one answers with exactly the keys
   * it always did.
   *
   * THE DISCOUNT IS NOT SENT. Orders stored before this change carry promoPercent,
   * discountKsh and itemsSubtotal, and orders stored after it carry discountKsh and
   * promoAmountOff for accounting. This function builds `out` by naming the keys it
   * copies, so none of those can reach a browser; there is deliberately no
   * allow-by-default spread of the record here. */
  if (typeof record.promoCode === "string" && record.promoCode) out.promoCode = record.promoCode;
  return out;
}
