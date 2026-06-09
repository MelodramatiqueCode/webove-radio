import fs from "fs/promises";
import path from "path";

function root(): string {
  return path.join(process.env.COMPLIANCE_DATA_DIR ?? path.join(process.cwd(), "data"), "broadcast");
}

export async function readBroadcastLogFs(): Promise<string | null> {
  try {
    return await fs.readFile(path.join(root(), "log.json"), "utf8");
  } catch {
    return null;
  }
}

export async function writeBroadcastLogFs(content: string): Promise<void> {
  await fs.mkdir(root(), { recursive: true });
  await fs.writeFile(path.join(root(), "log.json"), content, "utf8");
}
