/* Server-side ad measurement for an opted-in, confirmed payment. */
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sendMetaPurchase(env, order) {
  const dataset = env.META_DATASET_ID;
  const token = env.META_CONVERSIONS_ACCESS_TOKEN;
  const testCode = env.META_TEST_EVENT_CODE;
  if (!/^\d+$/.test(dataset ?? "") || !token || (env.MPESA_ENV !== "live" && !testCode)) return;
  if (order.status !== "paid" || !order.measurementAgent || !order.reference) return;
  if (!Number.isFinite(order.settledAt) || !Number.isFinite(order.amountPaid) || order.amountPaid <= 0) return;
  const phone = typeof order.msisdn === "string" ? order.msisdn.replace(/^\+/, "") : "";
  if (!/^254\d{9}$/.test(phone)) return;

  try {
    // A stable ID gives Meta the same identifier if callback and polling race.
    const event = {
      event_name: "Purchase",
      event_time: Math.floor(order.settledAt / 1000),
      event_id: await sha256(`momentaura-purchase:${order.reference}`),
      action_source: "website",
      event_source_url: "https://momentaurastores.co.ke/checkout",
      user_data: {
        ph: [await sha256(phone)],
        client_user_agent: order.measurementAgent,
      },
      custom_data: { currency: "KES", value: order.amountPaid },
    };
    const response = await fetch(`https://graph.facebook.com/v25.0/${dataset}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event], ...(testCode ? { test_event_code: testCode } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.log(JSON.stringify({ at: "meta_purchase", code: "rejected", status: response.status }));
    }
  } catch {
    console.log(JSON.stringify({ at: "meta_purchase", code: "request_failed" }));
  }
}
