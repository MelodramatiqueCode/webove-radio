import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getBroadcastLog } from "./_lib/broadcastLogStore.js";
import { getBookings } from "./_lib/marketplaceStore.js";
import {
  computeLiveState,
  getStreamStateRaw,
  isBreakTrack,
} from "./_lib/streamStore.js";
import { isAdminUserId, isStaffUserId, requireAuth } from "./_lib/sessionAuth.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Metóda nie je povolená" });
  }

  if (!process.env.AUTH_SECRET) {
    return res.status(503).json({ error: "Server nie je nakonfigurovaný" });
  }

  const session = requireAuth(req, res);
  if (!session) return;

  if (!isStaffUserId(session.userId)) {
    return res.status(403).json({ error: "Len personál" });
  }

  try {
    const state = computeLiveState(await getStreamStateRaw());
    const bookings = await getBookings();
    const isAdmin = isAdminUserId(session.userId);

    const pendingPayment = bookings.filter((b) => b.status === "pending_payment").length;
    const awaitingApproval = isAdmin
      ? bookings.filter((b) => b.status === "paid").length
      : 0;

    const track = state.currentTrack;
    const broadcastLog = await getBroadcastLog(15);

    return res.status(200).json({
      stream: {
        status: state.status,
        playlistName: state.playlistName,
        currentTitle: track?.title ?? null,
        currentArtist: track?.artist ?? null,
        currentKind: track?.kind ?? null,
        isBreak: isBreakTrack(track),
        breakQueueLength: state.breakQueue.length,
        campaignAutoEnabled: state.campaignAutoEnabled,
        listenUrl: "/listen",
      },
      marketplace: {
        pendingPayment,
        awaitingApproval,
      },
      broadcastLog,
      isAdmin,
    });
  } catch (err) {
    console.error("dashboard error", err);
    return res.status(500).json({ error: "Chyba servera" });
  }
}
