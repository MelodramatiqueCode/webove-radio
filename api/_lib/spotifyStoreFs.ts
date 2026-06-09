import fs from "fs/promises";
import path from "path";

const ROOT = path.join(process.cwd(), ".data", "spotify");

async function ensureDir(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

export async function readSpotifyFs(relativePath: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(ROOT, relativePath), "utf8");
  } catch {
    return null;
  }
}

export async function writeSpotifyFs(relativePath: string, content: string): Promise<void> {
  const filePath = path.join(ROOT, relativePath);
  await ensureDir(filePath);
  await fs.writeFile(filePath, content, "utf8");
}
