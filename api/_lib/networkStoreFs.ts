import fs from "fs/promises";
import path from "path";

function root(): string {
  return path.join(process.env.NETWORK_DATA_DIR ?? path.join(process.cwd(), "data"), "network");
}

export async function readNetworkFs(name: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(root(), name), "utf8");
  } catch {
    return null;
  }
}

export async function writeNetworkFs(name: string, content: string): Promise<void> {
  await fs.mkdir(root(), { recursive: true });
  await fs.writeFile(path.join(root(), name), content, "utf8");
}
