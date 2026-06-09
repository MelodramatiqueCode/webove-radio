import type { VercelRequest, VercelResponse } from "@vercel/node";
import { parseBody, requireAuth } from "./_lib/sessionAuth.js";
import { getBookings, updateBooking } from "./_lib/marketplaceStore.js";
import { getStripe, requestOrigin, stripeEnabled } from "./_lib/stripe.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metóda nie je povolená" });
  }

  if (!process.env.AUTH_SECRET) {
    return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
  }

  if (!stripeEnabled()) {
    return res.status(503).json({ error: "Platba kartou nie je dostupná" });
  }

  const session = requireAuth(req, res);
  if (!session) return;

  try {
    const body = parseBody<{ bookingId?: string }>(req.body);
    const bookingId = body.bookingId?.trim();
    if (!bookingId) {
      return res.status(400).json({ error: "Chýba bookingId" });
    }

    const bookings = await getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) {
      return res.status(404).json({ error: "Rezervácia neexistuje" });
    }

    const isOwner = booking.createdBy === session.userId;
    if (!isOwner) {
      return res.status(403).json({ error: "Nemáte oprávnenie" });
    }

    if (booking.status !== "pending_payment") {
      return res.status(400).json({ error: "Rezervácia nie je v stave čakania na platbu" });
    }

    const stripe = getStripe();
    const origin = requestOrigin(req);
    const amountCents = Math.round(booking.priceEur * 100);

    if (amountCents < 50) {
      return res.status(400).json({ error: "Cena slotu je príliš nízka pre Stripe" });
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: booking.advertiserEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: amountCents,
            product_data: {
              name: `Reklamný slot: ${booking.slotTitle}`,
              description: `${booking.title} · ${booking.clientName}`,
            },
          },
        },
      ],
      metadata: {
        bookingId: booking.id,
      },
      success_url: `${origin}/?tab=marketplace&payment=success&booking=${encodeURIComponent(booking.id)}`,
      cancel_url: `${origin}/?tab=marketplace&payment=cancel&booking=${encodeURIComponent(booking.id)}`,
    });

    if (!checkoutSession.url) {
      return res.status(500).json({ error: "Stripe nevrátil URL platby" });
    }

    await updateBooking(booking.id, {
      stripeCheckoutSessionId: checkoutSession.id,
    });

    return res.status(200).json({ url: checkoutSession.url });
  } catch (err) {
    console.error("marketplace-checkout error", err);
    return res.status(500).json({ error: "Chyba pri vytváraní platby" });
  }
}
