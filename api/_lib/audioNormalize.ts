import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

/** Spotify / YouTube streaming cieľ (ITU-R BS.1770) */
export const SPOTIFY_TARGET_LUFS = -14;

const TRUE_PEAK_DBTP = -1.0;
const LRA = 11;

type LoudnormMeasure = {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
};

function ffmpegBinary(): string {
  if (!ffmpegPath) {
    throw new Error("ffmpeg nie je dostupný na serveri");
  }
  return ffmpegPath;
}

function runFfmpeg(args: string[]): Promise<{ stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBinary(), args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) {
        resolve({ stderr });
        return;
      }
      reject(new Error(`ffmpeg skončil s kódom ${code}: ${stderr.slice(-600)}`));
    });
  });
}

function parseLoudnormJson(stderr: string): LoudnormMeasure {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Nepodarilo sa prečítať loudness analýzu");
  }
  const parsed = JSON.parse(stderr.slice(start, end + 1)) as Partial<LoudnormMeasure>;
  if (
    !parsed.input_i ||
    !parsed.input_tp ||
    !parsed.input_lra ||
    !parsed.input_thresh ||
    parsed.target_offset === undefined
  ) {
    throw new Error("Neúplná loudness analýza");
  }
  return parsed as LoudnormMeasure;
}

/**
 * Normalizuje MP3 na Spotify úroveň (−14 LUFS), dvojpass loudnorm.
 */
export async function normalizeMp3ForSpotify(buffer: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "webove-radio-norm-"));
  const inputPath = join(dir, "input.mp3");
  const outputPath = join(dir, "output.mp3");

  try {
    await writeFile(inputPath, new Uint8Array(buffer));

    const measure = await runFfmpeg([
      "-hide_banner",
      "-nostats",
      "-y",
      "-i",
      inputPath,
      "-af",
      `loudnorm=I=${SPOTIFY_TARGET_LUFS}:TP=${TRUE_PEAK_DBTP}:LRA=${LRA}:print_format=json`,
      "-f",
      "null",
      "-",
    ]);
    const stats = parseLoudnormJson(measure.stderr);

    await runFfmpeg([
      "-hide_banner",
      "-nostats",
      "-y",
      "-i",
      inputPath,
      "-af",
      `loudnorm=I=${SPOTIFY_TARGET_LUFS}:TP=${TRUE_PEAK_DBTP}:LRA=${LRA}:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`,
      "-ar",
      "44100",
      "-codec:a",
      "libmp3lame",
      "-b:a",
      "192k",
      outputPath,
    ]);

    return await readFile(outputPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function probeMp3DurationLabel(buffer: Buffer): Promise<string | null> {
  const dir = await mkdtemp(join(tmpdir(), "webove-radio-probe-"));
  const inputPath = join(dir, "input.mp3");
  try {
    await writeFile(inputPath, new Uint8Array(buffer));
    const { stderr } = await runFfmpeg([
      "-hide_banner",
      "-i",
      inputPath,
      "-f",
      "null",
      "-",
    ]);
    const match = stderr.match(/Duration:\s(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Math.floor(Number(match[3]));
    const totalMinutes = hours * 60 + minutes;
    return `${totalMinutes}:${seconds.toString().padStart(2, "0")}`;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
