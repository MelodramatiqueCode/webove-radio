import { normalizeMp3ForSpotify } from "./audioNormalize.js";

export const SPOTIFY_NORMALIZE_ERROR =
  "Normalizácia hlasitosti (Spotify −14 LUFS) zlyhala. Skúste iný MP3 súbor.";

/** Normalizuje nahrané MP3 na Spotify úroveň (−14 LUFS). */
export async function normalizeUploadedMp3(buffer: Buffer): Promise<Buffer> {
  return normalizeMp3ForSpotify(buffer);
}
