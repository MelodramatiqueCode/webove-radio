import type {
  ComplianceContract,
  ComplianceContractKind,
  ComplianceProfile,
  ExistingLicenseKind,
  LicenseRecommendation,
  PremiseInfo,
  User,
} from "../types";

const SOZA_FAQ = "https://moja.soza.sk/stranka/faq-1";
const SOZA_SITE = "https://www.soza.sk";
const SLOVGRAM_SITE = "https://www.slovgram.sk";

const CONTRACT_META: Record<
  ComplianceContractKind,
  Omit<LicenseRecommendation, "required">
> = {
  platform_service: {
    id: "platform_service",
    title: "Zmluva o službe webového rádia",
    provider: "Platforma",
    summary:
      "Obchodné podmienky medzi prevádzkou a platformou — rozsah služby, zodpovednosť za playlisty a reporty.",
  },
  joint_license: {
    id: "joint_license",
    title: "Spoločná licenčná zmluva (Dohoda o spoločnej správe)",
    provider: "Spoločná správa",
    summary:
      "Jedna zmluva cez SOZA, SLOVGRAM, LITA alebo SAPA pokrýva verejné prehrávanie v prevádzke cez technické zariadenie.",
    externalUrl: SLOVGRAM_SITE,
  },
  soza_online: {
    id: "soza_online",
    title: "Licencia SOZA — internetové / online vysielanie",
    provider: "SOZA",
    summary:
      "Povinné pri vlastnom webovom rádiu alebo online streamu chránených skladieb. Zahŕňa report playlistov.",
    externalUrl: SOZA_SITE,
  },
  soza_venue: {
    id: "soza_venue",
    title: "Licencia SOZA — prevádzka (autorské dielo)",
    provider: "SOZA",
    summary:
      "Súhlas autorov a vydavateľov hudobných diel pri verejnom prehrávaní v prevádzke.",
    externalUrl: SOZA_SITE,
  },
  soza_event: {
    id: "soza_event",
    title: "Licencia SOZA — jednorazové podujatie",
    provider: "SOZA",
    summary: "Elektronická žiadosť o licenciu pred podujatím s reprodukovanou hudbou.",
    externalUrl: SOZA_SITE,
  },
  slovgram_venue: {
    id: "slovgram_venue",
    title: "Licencia SLOVGRAM — prevádzka (fonogramy)",
    provider: "SLOVGRAM",
    summary:
      "Práva výkonných umelcov a výrobcov záznamov pri reprodukovanom prehrávaní v prevádzke.",
    externalUrl: SLOVGRAM_SITE,
  },
  slovgram_event: {
    id: "slovgram_event",
    title: "Hlásenie / zmluva SLOVGRAM — podujatie",
    provider: "SLOVGRAM",
    summary:
      "Pri podujatiach s reprodukovanou hudbou treba nahlásiť aj SLOVGRAM — nestačí len SOZA.",
    externalUrl: SLOVGRAM_SITE,
  },
  advertiser: {
    id: "advertiser",
    title: "Zmluva s inzerentom (reklamný priestor)",
    provider: "Platforma",
    summary:
      "Voliteľné — predaj reklamného slotu, schválenie spotu a fakturácia pod jednou strechou.",
  },
};

function isVenueType(type: PremiseInfo["type"]): boolean {
  return type === "prevadzka" || type === "hotel_resto";
}

function needsSozaOnline(premise: PremiseInfo): boolean {
  return premise.usesOnlineStream || premise.type === "webove_radio";
}

function needsJointOrSeparate(
  premise: PremiseInfo,
  existing: ExistingLicenseKind,
): boolean {
  if (!isVenueType(premise.type)) return false;
  if (!premise.usesReproducedMusic) return false;
  return existing === "none" || existing === "unknown";
}

function needsSlovgramForVenue(
  premise: PremiseInfo,
  existing: ExistingLicenseKind,
): boolean {
  if (!isVenueType(premise.type)) return false;
  if (!premise.usesReproducedMusic) return false;
  return (
    existing === "none" ||
    existing === "unknown" ||
    existing === "soza_only"
  );
}

export function evaluateLicenseRequirements(
  premise: PremiseInfo,
  existingLicense: ExistingLicenseKind,
  includeAdvertiser = false,
): LicenseRecommendation[] {
  const required = new Set<ComplianceContractKind>();
  required.add("platform_service");

  if (needsJointOrSeparate(premise, existingLicense)) {
    required.add("joint_license");
  }

  if (needsSozaOnline(premise)) {
    required.add("soza_online");
  }

  if (isVenueType(premise.type) && premise.usesReproducedMusic) {
    if (
      existingLicense === "none" ||
      existingLicense === "unknown" ||
      existingLicense === "slovgram_only"
    ) {
      required.add("soza_venue");
    }
  }

  if (premise.type === "podujatie" && premise.usesReproducedMusic) {
    required.add("soza_event");
    required.add("slovgram_event");
  }

  if (needsSlovgramForVenue(premise, existingLicense)) {
    required.add("slovgram_venue");
  }

  if (includeAdvertiser) {
    required.add("advertiser");
  }

  const order: ComplianceContractKind[] = [
    "platform_service",
    "joint_license",
    "soza_venue",
    "soza_online",
    "soza_event",
    "slovgram_venue",
    "slovgram_event",
    "advertiser",
  ];

  return order
    .filter((id) => required.has(id))
    .map((id) => ({
      ...CONTRACT_META[id],
      required: true,
    }));
}

export function buildDefaultPremise(): PremiseInfo {
  return {
    name: "",
    type: "prevadzka",
    city: "",
    usesReproducedMusic: true,
    usesOnlineStream: true,
    areaM2: undefined,
    notes: "",
  };
}

export function mergeContractsWithRecommendations(
  recommendations: LicenseRecommendation[],
  existing: ComplianceContract[] = [],
): ComplianceContract[] {
  const byKind = new Map(existing.map((c) => [c.kind, c]));
  return recommendations.map((rec) => {
    const prev = byKind.get(rec.id);
    return (
      prev ?? {
        kind: rec.id,
        status: "not_started" as const,
      }
    );
  });
}

export function createComplianceProfile(
  userId: string,
  premise: PremiseInfo,
  existingLicense: ExistingLicenseKind,
): ComplianceProfile {
  const recommendations = evaluateLicenseRequirements(premise, existingLicense);
  const now = new Date().toISOString();
  return {
    userId,
    premise,
    existingLicense,
    broadcastStatus: "incomplete",
    contracts: mergeContractsWithRecommendations(recommendations),
    recommendations,
    updatedAt: now,
  };
}

export function getComplianceHints(premise: PremiseInfo): string[] {
  const hints: string[] = [];

  if (premise.type === "webove_radio" || premise.usesOnlineStream) {
    hints.push(
      "Online vysielanie vyžaduje licenciu SOZA pre internetové použitie a pravidelné reporty playlistov.",
    );
  }

  if (premise.usesReproducedMusic && premise.type === "podujatie") {
    hints.push(
      "Pri podujatiach s reprodukovanou hudbou treba vysporiadať práva u SOZA aj SLOVGRAM.",
    );
  }

  if (isVenueType(premise.type) && premise.usesReproducedMusic) {
    hints.push(
      "Pre prevádzky odporúčame spoločnú licenčnú zmluvu — stačí osloviť jednu organizáciu (SOZA alebo SLOVGRAM).",
    );
    hints.push(
      `Viac informácií: ${SOZA_FAQ}`,
    );
  }

  if (!premise.usesReproducedMusic) {
    hints.push(
      "Pri výhradne živých vystúpeniach bez reprodukcie sa požiadavky líšia — overte si rozsah u SOZA/SLOVGRAM.",
    );
  }

  return hints;
}

export function canUserApproveCompliance(user: User): boolean {
  return user.role === "admin";
}

export function contractStatusLabel(status: ComplianceContract["status"]): string {
  switch (status) {
    case "not_started":
      return "Nezačaté";
    case "draft":
      return "Rozpracované";
    case "signed":
      return "Podpísané";
    case "verified":
      return "Overené";
  }
}

export function broadcastStatusLabel(status: ComplianceProfile["broadcastStatus"]): string {
  switch (status) {
    case "incomplete":
      return "Neúplné";
    case "ready_pending":
      return "Čaká na schválenie";
    case "approved":
      return "Schválené — môžete vysielať";
    case "blocked":
      return "Blokované";
  }
}
