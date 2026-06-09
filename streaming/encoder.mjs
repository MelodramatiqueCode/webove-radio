#!/usr/bin/env node
/**
 * Encodes the Webové Rádio program (from /api/stream?mode=encoder) into Icecast.
 * Requires: Node 18+, ffmpeg on PATH.
 */

import { spawn } from "child_process";

const API_URL = process.env.STREAM_ENCODER_URL?.trim();
const ICECAST_URL = process.env.ICECAST_URL?.trim();
const POLL_MS = Number(process.env.POLL_MS ?? 2000);

if (!API_URL || !ICECAST_URL) {
  console.error("Set STREAM_ENCODER_URL and ICECAST_URL");
  process.exit(1);
}

/** @type {import('child_process').ChildProcess | null} */
let ffmpeg = null;
/** @type {string | null} */
let activeTrackId = null;

function stopFfmpeg() {
  if (ffmpeg) {
    ffmpeg.kill("SIGTERM");
    ffmpeg = null;
  }
  activeTrackId = null;
}

/**
 * @param {{ status: string, track?: { id: string, url: string } | null, elapsedSec?: number }} data
 */
function syncPlayback(data) {
  if (data.status !== "live" || !data.track?.url) {
    if (ffmpeg) {
      console.log("[encoder] stream off/paused — stop");
      stopFfmpeg();
    }
    return;
  }

  if (data.track.id === activeTrackId && ffmpeg) {
    return;
  }

  stopFfmpeg();
  activeTrackId = data.track.id;

  const seek =
    typeof data.elapsedSec === "number" && data.elapsedSec > 2
      ? ["-ss", String(Math.floor(data.elapsedSec))]
      : [];

  const args = [
    "-loglevel",
    "warning",
    "-re",
    ...seek,
    "-i",
    data.track.url,
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    "-content_type",
    "audio/mpeg",
    "-f",
    "mp3",
    ICECAST_URL,
  ];

  console.log(`[encoder] play ${data.track.id}`);
  ffmpeg = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
  ffmpeg.stderr?.on("data", (chunk) => {
    const line = String(chunk).trim();
    if (line) console.error(`[ffmpeg] ${line}`);
  });
  ffmpeg.on("exit", (code, signal) => {
    console.log(`[ffmpeg] exit code=${code} signal=${signal ?? ""}`);
    ffmpeg = null;
    activeTrackId = null;
  });
}

async function poll() {
  try {
    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) {
      console.error(`[encoder] API ${res.status}`);
      return;
    }
    const data = await res.json();
    syncPlayback(data);
  } catch (err) {
    console.error("[encoder] poll error", err);
  }
}

process.on("SIGINT", () => {
  stopFfmpeg();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stopFfmpeg();
  process.exit(0);
});

console.log("[encoder] starting", {
  API_URL: API_URL.replace(/token=[^&]+/, "token=***"),
  ICECAST_URL,
});
void poll();
setInterval(poll, POLL_MS);
