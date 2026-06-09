import fs from "fs/promises";
import path from "path";

function root(): string {
  return path.join(process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data"), "campaigns");
}

export async function readCampaignFs(name: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(root(), name), "utf8");
  } catch {
    return null;
  }
}

export async function writeCampaignFs(name: string, content: string): Promise<void> {
  await fs.mkdir(root(), { recursive: true });
  await fs.writeFile(path.join(root(), name), content, "utf8");
}

export async function writeCampaignSpotFs(id: string, buffer: Buffer): Promise<void> {
  const dir = path.join(root(), "spots");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${id}.mp3`), new Uint8Array(buffer));
}

export async function readCampaignSpotFs(id: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(root(), "spots", `${id}.mp3`));
  } catch {
    return null;
  }
}

export async function deleteCampaignSpotFs(id: string): Promise<void> {
  try {
    await fs.rm(path.join(root(), "spots", `${id}.mp3`));
  } catch {
    /* neexistuje — nič netreba */
  }
}
