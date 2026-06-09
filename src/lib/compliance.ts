import type { ComplianceContract, ComplianceProfile, User } from "../types";

function requiredContracts(profile: ComplianceProfile): ComplianceContract[] {
  const requiredKinds = new Set(
    profile.recommendations.filter((r) => r.required).map((r) => r.id),
  );
  return profile.contracts.filter((c) => requiredKinds.has(c.kind));
}

function allRequiredSigned(profile: ComplianceProfile): boolean {
  const required = requiredContracts(profile);
  if (required.length === 0) return false;
  return required.every(
    (c) => c.status === "signed" || c.status === "verified",
  );
}

export function computeBroadcastStatus(
  profile: ComplianceProfile,
): ComplianceProfile["broadcastStatus"] {
  if (profile.broadcastStatus === "blocked") return "blocked";
  if (!profile.wizardCompletedAt) return "incomplete";

  const signed = allRequiredSigned(profile);
  if (!signed) return "incomplete";
  if (profile.broadcastStatus === "approved") return "approved";
  return "ready_pending";
}

export function canBroadcast(user: User, profile: ComplianceProfile | null): boolean {
  if (user.role === "admin") return true;
  if (!profile) return false;
  if (profile.broadcastStatus === "blocked") return false;
  if (profile.broadcastStatus === "approved") return true;
  if (user.role === "staff" && profile.broadcastStatus === "ready_pending") {
    return true;
  }
  if (user.role === "client" && profile.broadcastStatus === "ready_pending") {
    return true;
  }
  return false;
}

export function needsComplianceAttention(
  user: User,
  profile: ComplianceProfile | null,
): boolean {
  if (user.role === "admin") return false;
  if (!profile) return true;
  return profile.broadcastStatus === "incomplete" || profile.broadcastStatus === "blocked";
}

export function broadcastBlockReason(
  user: User,
  profile: ComplianceProfile | null,
): string | null {
  if (canBroadcast(user, profile)) return null;
  if (!profile) {
    return "Pred prehrávaním dokončite licenčný sprievodca v záložke Licencie.";
  }
  if (profile.broadcastStatus === "blocked") {
    return "Vysielanie bolo administrátorom zablokované. Kontaktujte podporu.";
  }
  const missing = requiredContracts(profile).filter(
    (c) => c.status !== "signed" && c.status !== "verified",
  );
  if (missing.length > 0) {
    return `Chýba ${missing.length} podpísaná zmluva — dokončite záložku Licencie.`;
  }
  if (!profile.wizardCompletedAt) {
    return "Dokončite licenčný sprievodca pred spustením hudby.";
  }
  return "Licencie nie sú v poriadku — skontrolujte záložku Licencie.";
}
