import { getAuthToken } from "./auth";
import type { ComplianceProfile } from "../types";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchComplianceProfile(
  userId: string,
): Promise<ComplianceProfile | null> {
  const token = getAuthToken();
  if (!token) return null;

  try {
    const res = await fetch(`/api/compliance?userId=${encodeURIComponent(userId)}`, {
      headers: authHeaders(),
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const data = (await res.json()) as { profile?: ComplianceProfile };
    return data.profile ?? null;
  } catch {
    return null;
  }
}

export async function saveComplianceProfileRemote(
  profile: ComplianceProfile,
): Promise<{ profile: ComplianceProfile; synced: boolean }> {
  const token = getAuthToken();
  if (!token) return { profile, synced: false };

  try {
    const res = await fetch("/api/compliance", {
      method: "PUT",
      headers: {
        ...authHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      profile?: ComplianceProfile;
      fallback?: boolean;
    };
    if (!res.ok) return { profile, synced: false };
    return { profile: data.profile ?? profile, synced: !data.fallback };
  } catch {
    return { profile, synced: false };
  }
}

export async function fetchAllComplianceProfilesRemote(): Promise<
  ComplianceProfile[]
> {
  const token = getAuthToken();
  if (!token) return [];

  try {
    const res = await fetch("/api/compliance?all=1", { headers: authHeaders() });
    if (!res.ok) return [];
    const data = (await res.json()) as { profiles?: ComplianceProfile[] };
    return data.profiles ?? [];
  } catch {
    return [];
  }
}

export async function uploadContractPdfRemote(
  userId: string,
  kind: string,
  file: File,
): Promise<{ ok: boolean; synced: boolean }> {
  const token = getAuthToken();
  if (!token) return { ok: false, synced: false };

  const buffer = await file.arrayBuffer();
  const dataBase64 = arrayBufferToBase64(buffer);

  try {
    const res = await fetch("/api/compliance-contract", {
      method: "POST",
      headers: {
        ...authHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId,
        kind,
        fileName: file.name,
        dataBase64,
      }),
    });
    if (!res.ok) return { ok: false, synced: false };
    return { ok: true, synced: true };
  } catch {
    return { ok: false, synced: false };
  }
}

export function contractPdfDownloadUrl(userId: string, kind: string): string {
  return `/api/compliance-contract?userId=${encodeURIComponent(userId)}&kind=${encodeURIComponent(kind)}`;
}

export async function contractPdfExistsRemote(
  userId: string,
  kind: string,
): Promise<boolean> {
  const token = getAuthToken();
  if (!token) return false;
  try {
    const res = await fetch(contractPdfDownloadUrl(userId, kind), {
      method: "HEAD",
      headers: authHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}
