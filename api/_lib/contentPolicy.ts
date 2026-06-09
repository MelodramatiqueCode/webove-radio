import { readComplianceProfile } from "./complianceStore.js";

export type ContentPolicy = {
  /** SoundHelix a iné demo URL — zakázané na prevádzkach */
  blockDemoMusic: boolean;
  /** Spotify nie je prevádzková licencia */
  blockSpotify: boolean;
  /** Hudba povolená len pri splnených zmluvách prevádzky */
  musicAllowed: boolean;
  /** Kampane (vlastné spoty) povolené aj bez hudobnej licencie */
  campaignsAllowed: boolean;
  message?: string;
};

const DEMO_URL_PATTERNS = [
  /soundhelix\.com/i,
  /example\.com.*mp3/i,
];

export function isDemoTrackUrl(url: string): boolean {
  return DEMO_URL_PATTERNS.some((re) => re.test(url));
}

export async function resolveVenueContentPolicy(input: {
  licenseUserId?: string;
  isNetworkDevice: boolean;
}): Promise<ContentPolicy> {
  const base: ContentPolicy = {
    blockDemoMusic: input.isNetworkDevice,
    blockSpotify: input.isNetworkDevice,
    musicAllowed: !input.isNetworkDevice,
    campaignsAllowed: true,
  };

  if (!input.isNetworkDevice) {
    return base;
  }

  base.message =
    "Sieťový player: používajte vlastné MP3 s právami alebo licencovaný katalóg. Demo skladby sú zakázané.";

  if (!input.licenseUserId) {
    base.musicAllowed = false;
    base.message +=
      " Prevádzka nemá priradený licenčný profil — v admin paneli Sieť priraďte zodpovedného používateľa.";
    return base;
  }

  const profile = await readComplianceProfile(input.licenseUserId);
  if (!profile) {
    base.musicAllowed = false;
    base.message += " Licenčný profil zodpovednej osoby neexistuje.";
    return base;
  }

  const status = profile.broadcastStatus as string | undefined;
  if (status === "approved" || status === "ready_pending") {
    base.musicAllowed = true;
    base.message = undefined;
    return base;
  }

  if (status === "blocked") {
    base.musicAllowed = false;
    base.campaignsAllowed = false;
    base.message = "Vysielanie prevádzky je zablokované — kontaktujte administrátora.";
    return base;
  }

  base.musicAllowed = false;
  base.message =
    "Dokončite licencie (SOZA/SLOVGRAM) v záložke Licencie pod priradeným účtom. Kampane môžu bežať po schválení zmlúv.";
  return base;
}
