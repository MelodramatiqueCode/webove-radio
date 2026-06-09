#!/usr/bin/env node
/**
 * Import prevádzok z CSV do API.
 *
 * Použitie:
 *   AUTH_TOKEN=<admin bearer> node scripts/import-venues.mjs docs/examples/venues.example.csv
 *   AUTH_TOKEN=... API_BASE=https://your-app.vercel.app node scripts/import-venues.mjs ./moje-prevadzky.csv
 */

import fs from "fs/promises";
import path from "path";

const csvPath = process.argv[2];
const token = process.env.AUTH_TOKEN;
const apiBase = (process.env.API_BASE ?? "http://localhost:3000").replace(/\/$/, "");

if (!csvPath) {
  console.error("Použitie: AUTH_TOKEN=... node scripts/import-venues.mjs <cesta.csv>");
  process.exit(1);
}

if (!token) {
  console.error("Chýba AUTH_SECRET relácia: nastavte AUTH_TOKEN (Bearer token admina).");
  process.exit(1);
}

const abs = path.resolve(csvPath);
const csv = await fs.readFile(abs, "utf8");

const res = await fetch(`${apiBase}/api/network-venues`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ csv }),
});

const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error("Import zlyhal:", data.error ?? res.status);
  process.exit(1);
}

console.log(
  `Hotovo: ${data.created ?? 0} nových, ${data.updated ?? 0} aktualizovaných, spolu ${data.venues?.length ?? "?"} prevádzok.`,
);
