import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "crypto";
import {
  isAdminUserId,
  parseBody,
  requireAuth,
} from "./_lib/sessionAuth.js";
import {
  activeBookingsAsCampaigns,
  addBooking,
  bookingToCampaignId,
  getAdSlots,
  getBookings,
  updateBooking,
  writeSpotAudio,
  type StoredAdBooking,
} from "./_lib/marketplaceStore.js";
import { stripeEnabled } from "./_lib/stripe.js";
import {
  normalizeUploadedMp3,
  SPOTIFY_NORMALIZE_ERROR,
} from "./_lib/normalizeUploadAudio.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const mode = typeof req.query.mode === "string" ? req.query.mode : "slots";

      if (mode === "campaigns") {
        const bookings = await getBookings();
        return res.status(200).json({
          campaigns: activeBookingsAsCampaigns(bookings),
        });
      }

      if (mode === "config") {
        return res.status(200).json({ stripeEnabled: stripeEnabled() });
      }

      const slots = await getAdSlots();

      if (mode === "bookings") {
        const session = requireAuth(req, res);
        if (!session) return;

        const bookings = await getBookings();
        const visible = isAdminUserId(session.userId)
          ? bookings
          : bookings.filter((b) => b.createdBy === session.userId);
        return res.status(200).json({ bookings: visible });
      }

      return res.status(200).json({ slots });
    }

    if (!process.env.AUTH_SECRET) {
      return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
    }

    const session = requireAuth(req, res);
    if (!session) return;

    if (req.method === "POST") {
      const body = parseBody<{
        slotId?: string;
        advertiserName?: string;
        advertiserEmail?: string;
        clientName?: string;
        title?: string;
        notes?: string;
        dataBase64?: string;
        fileName?: string;
      }>(req.body);

      const slotId = body.slotId ?? "";
      const slots = await getAdSlots();
      const slot = slots.find((s) => s.id === slotId);
      if (!slot) return res.status(404).json({ error: "Slot neexistuje" });

      const title = body.title?.trim();
      const clientName = body.clientName?.trim();
      const advertiserName = body.advertiserName?.trim();
      const advertiserEmail = body.advertiserEmail?.trim();

      if (!title || !clientName || !advertiserName || !advertiserEmail) {
        return res.status(400).json({ error: "Vyplňte všetky povinné polia" });
      }

      const id = crypto.randomUUID();
      let spotUrl: string | undefined;
      let spotFileName: string | undefined;

      if (body.dataBase64) {
        const buffer = Buffer.from(body.dataBase64, "base64");
        if (buffer.byteLength > 10 * 1024 * 1024) {
          return res.status(413).json({ error: "Spot je príliš veľký (max 10 MB)" });
        }
        let normalizedBuffer: Buffer;
        try {
          normalizedBuffer = await normalizeUploadedMp3(buffer);
        } catch (normErr) {
          console.error("marketplace normalize error", normErr);
          return res.status(422).json({ error: SPOTIFY_NORMALIZE_ERROR });
        }
        spotUrl = await writeSpotAudio(id, normalizedBuffer);
        spotFileName = body.fileName ?? `${id}.mp3`;
      }

      const booking: StoredAdBooking = {
        id,
        slotId: slot.id,
        slotTitle: slot.title,
        advertiserName,
        advertiserEmail,
        clientName,
        title,
        status: "pending_payment",
        priceEur: slot.priceEur,
        spotUrl,
        spotFileName,
        campaignId: bookingToCampaignId(id),
        createdAt: new Date().toISOString(),
        createdBy: session.userId,
        notes: body.notes?.trim(),
        days: slot.days,
        startTime: slot.startTime,
        endTime: slot.endTime,
        playsPerDay: slot.playsPerDay,
      };

      await addBooking(booking);
      return res.status(200).json({ booking });
    }

    if (req.method === "PATCH") {
      const id = typeof req.query.id === "string" ? req.query.id : "";
      if (!id) return res.status(400).json({ error: "Chýba id" });

      const body = parseBody<{ action?: string }>(req.body);
      const action = body.action ?? "";

      const bookings = await getBookings();
      const existing = bookings.find((b) => b.id === id);
      if (!existing) return res.status(404).json({ error: "Rezervácia neexistuje" });

      const isOwner = existing.createdBy === session.userId;
      const isAdmin = isAdminUserId(session.userId);

      if (action === "mark_paid") {
        if (!isOwner && !isAdmin) {
          return res.status(403).json({ error: "Nemáte oprávnenie" });
        }
        const updated = await updateBooking(id, {
          status: "paid",
          paymentMethod: "manual",
          paidAt: new Date().toISOString(),
        });
        return res.status(200).json({ booking: updated });
      }

      if (action === "approve") {
        if (!isAdmin) return res.status(403).json({ error: "Len admin" });
        if (!existing.spotUrl) {
          return res.status(400).json({ error: "Chýba audio spot" });
        }
        const updated = await updateBooking(id, {
          status: "active",
          approvedAt: new Date().toISOString(),
          approvedBy: session.userId,
        });
        return res.status(200).json({ booking: updated });
      }

      if (action === "reject") {
        if (!isAdmin) return res.status(403).json({ error: "Len admin" });
        const updated = await updateBooking(id, {
          status: "rejected",
          approvedAt: new Date().toISOString(),
          approvedBy: session.userId,
        });
        return res.status(200).json({ booking: updated });
      }

      if (action === "cancel") {
        if (!isOwner && !isAdmin) {
          return res.status(403).json({ error: "Nemáte oprávnenie" });
        }
        const updated = await updateBooking(id, { status: "cancelled" });
        return res.status(200).json({ booking: updated });
      }

      return res.status(400).json({ error: "Neplatná akcia" });
    }

    return res.status(405).json({ error: "Metóda nie je povolená" });
  } catch (err) {
    console.error("marketplace error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
