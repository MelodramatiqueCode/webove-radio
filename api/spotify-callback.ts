import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  exchangeSpotifyCode,
  fetchSpotifyProfile,
  spotifyAppOrigin,
  spotifyConfigured,
  verifySpotifyState,
} from "./_lib/spotifyOAuth.js";
import { resolveUserForSpotify } from "./_lib/radioUserStore.js";
import { signLoginTicket } from "./_lib/radioToken.js";
import { saveSpotifySession } from "./_lib/spotifyStore.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const origin = spotifyAppOrigin();

  try {
    if (!spotifyConfigured() || !process.env.AUTH_SECRET) {
      return res.redirect(302, `${origin}/?spotify=error&reason=config`);
    }

    const error = typeof req.query.error === "string" ? req.query.error : "";
    if (error) {
      return res.redirect(302, `${origin}/?spotify=denied`);
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state) {
      return res.redirect(302, `${origin}/?spotify=error&reason=missing`);
    }

    const verified = verifySpotifyState(state, process.env.AUTH_SECRET);
    if (!verified) {
      return res.redirect(302, `${origin}/?spotify=error&reason=state`);
    }

    const tokens = await exchangeSpotifyCode(code);
    if (!tokens.access_token || !tokens.refresh_token) {
      return res.redirect(302, `${origin}/?spotify=error&reason=token`);
    }

    const profile = await fetchSpotifyProfile(tokens.access_token);
    if (profile.product && profile.product !== "premium") {
      return res.redirect(302, `${origin}/?spotify=premium_required`);
    }

    if (!profile.id) {
      return res.redirect(302, `${origin}/?spotify=error&reason=profile`);
    }

    let userId: string;

    if (verified.purpose === "login") {
      const user = await resolveUserForSpotify({
        spotifyId: profile.id,
        displayName: profile.display_name,
        email: profile.email,
      });
      userId = user.id;
    } else {
      userId = verified.userId!;
    }

    await saveSpotifySession(userId, {
      refreshToken: tokens.refresh_token,
      scope: tokens.scope ?? "",
      linkedAt: new Date().toISOString(),
      displayName: profile.display_name,
    });

    if (verified.purpose === "login") {
      const ticket = signLoginTicket(
        { userId, exp: Date.now() + 2 * 60 * 1000 },
        process.env.AUTH_SECRET,
      );
      return res.redirect(
        302,
        `${origin}/?login_ticket=${encodeURIComponent(ticket)}&tab=spotify`,
      );
    }

    return res.redirect(302, `${origin}/?tab=spotify&spotify=linked`);
  } catch (err) {
    console.error("spotify callback error", err);
    return res.redirect(302, `${origin}/?spotify=error&reason=server`);
  }
}
