import fs from "fs/promises";
import path from "path";
import {
  blobExists,
  blobListIds,
  blobReadBuffer,
  blobReadText,
  blobStorageEnabled,
  blobWriteBuffer,
  blobWriteText,
  complianceBlobPath,
  contractBlobPath,
  playbackBlobPath,
} from "./blobStore.js";

export type StoredComplianceProfile = Record<string, unknown> & {
  userId: string;
  updatedAt: string;
};

export type StoredPlaybackEntry = {
  id: string;
  userId: string;
  trackId: string;
  title: string;
  artist: string;
  playlistId?: string;
  playlistName?: string;
  playedAt: string;
  durationSeconds?: number;
};

function dataRoot(): string {
  return process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data");
}

function profilePath(userId: string): string {
  return path.join(dataRoot(), "compliance", `${userId}.json`);
}

function playbackPath(userId: string): string {
  return path.join(dataRoot(), "playback", `${userId}.json`);
}

function contractPath(userId: string, kind: string): string {
  const safeKind = kind.replace(/[^a-z0-9_-]/gi, "");
  return path.join(dataRoot(), "contracts", userId, `${safeKind}.pdf`);
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function readComplianceProfile(
  userId: string,
): Promise<StoredComplianceProfile | null> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(complianceBlobPath(userId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredComplianceProfile;
    } catch {
      return null;
    }
  }

  try {
    const raw = await fs.readFile(profilePath(userId), "utf8");
    return JSON.parse(raw) as StoredComplianceProfile;
  } catch {
    return null;
  }
}

export async function writeComplianceProfile(
  profile: StoredComplianceProfile,
): Promise<void> {
  const json = JSON.stringify(profile, null, 2);

  if (blobStorageEnabled()) {
    await blobWriteText(complianceBlobPath(profile.userId), json);
    return;
  }

  await ensureDir(path.dirname(profilePath(profile.userId)));
  await fs.writeFile(profilePath(profile.userId), json, "utf8");
}

export async function listComplianceUserIds(): Promise<string[]> {
  if (blobStorageEnabled()) {
    return blobListIds("compliance/");
  }

  const dir = path.join(dataRoot(), "compliance");
  try {
    const files = await fs.readdir(dir);
    return files
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
}

export async function readPlaybackLog(userId: string): Promise<StoredPlaybackEntry[]> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(playbackBlobPath(userId));
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as StoredPlaybackEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  try {
    const raw = await fs.readFile(playbackPath(userId), "utf8");
    const parsed = JSON.parse(raw) as StoredPlaybackEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendPlaybackEntries(
  userId: string,
  entries: StoredPlaybackEntry[],
): Promise<StoredPlaybackEntry[]> {
  const existing = await readPlaybackLog(userId);
  const merged = [...existing, ...entries].slice(-5000);
  const json = JSON.stringify(merged, null, 2);

  if (blobStorageEnabled()) {
    await blobWriteText(playbackBlobPath(userId), json);
    return merged;
  }

  await ensureDir(path.dirname(playbackPath(userId)));
  await fs.writeFile(playbackPath(userId), json, "utf8");
  return merged;
}

export async function writeContractPdf(
  userId: string,
  kind: string,
  buffer: Buffer,
): Promise<void> {
  if (blobStorageEnabled()) {
    await blobWriteBuffer(contractBlobPath(userId, kind), buffer, "application/pdf");
    return;
  }

  const filePath = contractPath(userId, kind);
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, new Uint8Array(buffer));
}

export async function readContractPdf(
  userId: string,
  kind: string,
): Promise<Buffer | null> {
  if (blobStorageEnabled()) {
    return blobReadBuffer(contractBlobPath(userId, kind));
  }

  try {
    return await fs.readFile(contractPath(userId, kind));
  } catch {
    return null;
  }
}

export async function contractPdfExists(
  userId: string,
  kind: string,
): Promise<boolean> {
  if (blobStorageEnabled()) {
    return blobExists(contractBlobPath(userId, kind));
  }

  try {
    await fs.access(contractPath(userId, kind));
    return true;
  } catch {
    return false;
  }
}
