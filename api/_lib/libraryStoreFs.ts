import fs from "fs/promises";
import path from "path";

function root(): string {
  return path.join(process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data"), "library");
}

export async function readLibraryFs(name: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(root(), name), "utf8");
  } catch {
    return null;
  }
}

export async function writeLibraryFs(name: string, content: string): Promise<void> {
  const filePath = path.join(root(), name);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf8");
}

export async function writeTrackFs(id: string, buffer: Buffer): Promise<void> {
  const filePath = path.join(root(), "tracks", `${id}.mp3`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, new Uint8Array(buffer));
}

export async function readTrackFs(id: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(root(), "tracks", `${id}.mp3`));
  } catch {
    return null;
  }
}

export async function deleteTrackFs(id: string): Promise<void> {
  try {
    await fs.rm(path.join(root(), "tracks", `${id}.mp3`));
  } catch {
    /* súbor neexistuje — netreba nič robiť */
  }
}
