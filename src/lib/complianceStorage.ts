import type { ComplianceProfile, User } from "../types";
import {
  buildDefaultPremise,
  createComplianceProfile,
  mergeContractsWithRecommendations,
  evaluateLicenseRequirements,
} from "./complianceWizard";
import {
  fetchComplianceProfile,
  saveComplianceProfileRemote,
} from "./complianceApi";
import { computeBroadcastStatus } from "./compliance";

const PREFIX = "webove-radio:compliance:";

export function getComplianceProfile(userId: string): ComplianceProfile | null {
  try {
    const raw = localStorage.getItem(`${PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as ComplianceProfile;
  } catch {
    return null;
  }
}

export function saveComplianceProfile(profile: ComplianceProfile): void {
  try {
    localStorage.setItem(
      `${PREFIX}${profile.userId}`,
      JSON.stringify({
        ...profile,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    /* ignore */
  }
}

export async function loadComplianceProfile(userId: string): Promise<ComplianceProfile> {
  const remote = await fetchComplianceProfile(userId);
  if (remote) {
    const withStatus = {
      ...refreshRecommendations(remote),
      broadcastStatus: computeBroadcastStatus(remote),
    };
    saveComplianceProfile(withStatus);
    return withStatus;
  }
  return getOrCreateComplianceProfile(userId);
}

export async function persistComplianceProfile(
  profile: ComplianceProfile,
): Promise<{ profile: ComplianceProfile; synced: boolean }> {
  const refreshed = refreshRecommendations(profile);
  const withStatus = {
    ...refreshed,
    broadcastStatus: computeBroadcastStatus(refreshed),
  };
  saveComplianceProfile(withStatus);
  const { profile: saved, synced } = await saveComplianceProfileRemote(withStatus);
  const final = synced ? refreshRecommendations(saved) : withStatus;
  final.broadcastStatus = computeBroadcastStatus(final);
  saveComplianceProfile(final);
  return { profile: final, synced };
}

export function getOrCreateComplianceProfile(userId: string): ComplianceProfile {
  const existing = getComplianceProfile(userId);
  if (existing) return refreshRecommendations(existing);
  return createComplianceProfile(userId, buildDefaultPremise(), "unknown");
}

export function refreshRecommendations(profile: ComplianceProfile): ComplianceProfile {
  const recommendations = evaluateLicenseRequirements(
    profile.premise,
    profile.existingLicense,
  );
  return {
    ...profile,
    recommendations,
    contracts: mergeContractsWithRecommendations(
      recommendations,
      profile.contracts,
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function listComplianceProfiles(userIds: string[]): ComplianceProfile[] {
  return userIds
    .map((id) => getComplianceProfile(id))
    .filter((p): p is ComplianceProfile => p !== null);
}

export function adminApproveBroadcast(
  profile: ComplianceProfile,
  adminUserId: string,
): ComplianceProfile {
  const now = new Date().toISOString();
  return {
    ...profile,
    broadcastStatus: "approved",
    contracts: profile.contracts.map((c) =>
      c.status === "signed" || c.status === "verified"
        ? {
            ...c,
            status: "verified" as const,
            verifiedAt: c.verifiedAt ?? now,
            verifiedBy: c.verifiedBy ?? adminUserId,
          }
        : c,
    ),
    updatedAt: now,
  };
}

export function adminBlockBroadcast(profile: ComplianceProfile): ComplianceProfile {
  return {
    ...profile,
    broadcastStatus: "blocked",
    updatedAt: new Date().toISOString(),
  };
}

export function complianceSummaryForUser(
  user: User,
  profile: ComplianceProfile | null,
): { ok: boolean; label: string } {
  if (user.role === "admin") {
    return { ok: true, label: "Admin — bez obmedzenia" };
  }
  if (!profile) {
    return { ok: false, label: "Chýba licenčný profil" };
  }
  if (profile.broadcastStatus === "approved") {
    return { ok: true, label: "Licencie schválené" };
  }
  if (profile.broadcastStatus === "blocked") {
    return { ok: false, label: "Vysielanie blokované" };
  }
  if (profile.broadcastStatus === "ready_pending") {
    return {
      ok: user.role === "staff",
      label: user.role === "staff" ? "Personál — dočasný prístup" : "Čaká na schválenie",
    };
  }
  return { ok: false, label: "Dokončite licencie a zmluvy" };
}
