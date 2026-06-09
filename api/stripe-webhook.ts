import type { VercelRequest, VercelResponse } from "@vercel/node";
import type Stripe from "stripe";
import { getBookings, updateBooking } from "./_lib/marketplaceStore.js";
import { getStripe, readRawBody, stripeEnabled } from "./_lib/stripe.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

async function markBookingPaidFromStripe(
  bookingId: string,
  stripeCheckoutSessionId: string,
  stripePaymentIntentId?: string | null,
) {
  const bookings = await getBookings();
  const existing = bookings.find((b) => b.id === bookingId);
  if (!existing) {
    console.warn("stripe-webhook: booking not found", bookingId);
    return;
  }

  if (existing.status === "paid" || existing.status === "active" || existing.status === "approved") {
    return;
  }

  if (existing.status !== "pending_payment") {
    console.warn("stripe-webhook: unexpected status", existing.status, bookingId);
    return;
  }

  await updateBooking(bookingId, {
    status: "paid",
    paymentMethod: "stripe",
    paidAt: new Date().toISOString(),
    stripeCheckoutSessionId,
    stripePaymentIntentId: stripePaymentIntentId ?? undefined,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metóda nie je povolená" });
  }

  if (!stripeEnabled()) {
    return res.status(503).json({ error: "Stripe nie je nakonfigurovaný" });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return res.status(503).json({ error: "Chýba STRIPE_WEBHOOK_SECRET" });
  }

  const signature = req.headers["stripe-signature"];
  if (!signature || typeof signature !== "string") {
    return res.status(400).json({ error: "Chýba Stripe podpis" });
  }

  let event: Stripe.Event;

  try {
    const rawBody = await readRawBody(req);
    const stripe = getStripe();
    // new Uint8Array(...) dáva Uint8Array<ArrayBuffer> (Stripe WebhookPayload),
    // čím sa vyhneme nesúladu Buffer typov medzi lib verziami. Bajty sú zhodné.
    event = stripe.webhooks.constructEvent(new Uint8Array(rawBody), signature, webhookSecret);
  } catch (err) {
    console.error("stripe-webhook signature error", err);
    return res.status(400).json({ error: "Neplatný webhook podpis" });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const checkoutSession = event.data.object as Stripe.Checkout.Session;
      const bookingId = checkoutSession.metadata?.bookingId;

      if (!bookingId) {
        console.warn("stripe-webhook: missing bookingId metadata");
        return res.status(200).json({ received: true });
      }

      if (checkoutSession.payment_status !== "paid") {
        return res.status(200).json({ received: true });
      }

      const paymentIntentId =
        typeof checkoutSession.payment_intent === "string"
          ? checkoutSession.payment_intent
          : checkoutSession.payment_intent?.id;

      await markBookingPaidFromStripe(bookingId, checkoutSession.id, paymentIntentId);
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error("stripe-webhook handler error", err);
    return res.status(500).json({ error: "Chyba spracovania webhooku" });
  }
}
