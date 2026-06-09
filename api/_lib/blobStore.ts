import {
  get,
  head,
  list,
  put,
} from "@vercel/blob";

export function blobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function safeUserId(userId: string): string {
  return userId.replace(/[^a-z0-9_-]/gi, "");
}

function safeKind(kind: string): string {
  return kind.replace(/[^a-z0-9_-]/gi, "");
}

export function complianceBlobPath(userId: string): string {
  return `compliance/${safeUserId(userId)}.json`;
}

export function playbackBlobPath(userId: string): string {
  return `playback/${safeUserId(userId)}.json`;
}

export function contractBlobPath(userId: string, kind: string): string {
  return `contracts/${safeUserId(userId)}/${safeKind(kind)}.pdf`;
}

export async function blobReadText(pathname: string): Promise<string | null> {
  try {
    const result = await head(pathname);
    if (!result) return null;
    const blob = await get(pathname, { access: "private" });
    if (!blob?.stream) return null;
    return await new Response(blob.stream).text();
  } catch {
    return null;
  }
}

export async function blobWriteText(
  pathname: string,
  content: string,
): Promise<void> {
  await put(pathname, content, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    // 0 = bez CDN cache. Inak Blob vracia zastarané čítania a read-modify-write
    // (napr. custom.json, queue.json) stráca zmeny.
    cacheControlMaxAge: 0,
  });
}

export async function blobWriteBuffer(
  pathname: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  await put(pathname, buffer, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
    // 0 = bez CDN cache, aby sa po preuploadovaní audia neservoval starý súbor.
    cacheControlMaxAge: 0,
  });
}

export async function blobReadBuffer(pathname: string): Promise<Buffer | null> {
  try {
    const result = await head(pathname);
    if (!result) return null;
    const blob = await get(pathname, { access: "private" });
    if (!blob?.stream) return null;
    const arrayBuffer = await new Response(blob.stream).arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

export async function blobExists(pathname: string): Promise<boolean> {
  try {
    const result = await head(pathname);
    return result !== null;
  } catch {
    return false;
  }
}

export async function blobListIds(prefix: string): Promise<string[]> {
  const { blobs } = await list({ prefix });
  return blobs
    .map((b) => b.pathname)
    .filter((p) => p.startsWith(prefix) && p.endsWith(".json"))
    .map((p) => p.slice(prefix.length).replace(/\.json$/, ""));
}
