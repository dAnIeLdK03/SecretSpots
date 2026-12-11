// Imports spots from a JSON file through the public API, as a regular (non-admin) user.
// Every spot lands as "Pending" — approve them from the admin panel afterwards.
//
//   node import-spots.mjs spots.json --check                          # validate the file only
//   API_URL=https://<api>.onrender.com node import-spots.mjs spots.json
//
// Photo paths are relative to the JSON file. Spots you already have (same name) are skipped,
// so it is safe to run again after fixing an error.

import { readFile, stat } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const CATEGORIES = [
  "Nature", "Viewpoint", "Cafe", "Abandoned", "Waterfall", "Cave", "Landmark", "BeachOrLake",
  "Spring", "MonasteryOrChurch", "CampingSpot", "RockFormation", "RailwayTunnel",
  "FortressRuins", "Other",
];
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const file = args.find((a) => !a.startsWith("--"));
if (!file) fail("Usage: node import-spots.mjs <spots.json> [--check]");

const spots = JSON.parse(await readFile(file, "utf8"));
const baseDir = dirname(resolve(file));
await validate(spots);
console.log(`File is valid: ${spots.length} spot(s).`);
if (checkOnly) process.exit(0);

const apiUrl = process.env.API_URL?.replace(/\/+$/, "");
if (!apiUrl) fail("Set API_URL to the API address, e.g. https://secretspots-api.onrender.com");

const email = await ask("Email: ");
const password = await ask("Password: ", { hidden: true });

console.log("Signing in (the API may need a minute to wake up)...");
// Declared before the first api() call, which reads it.
let token = null;
token = (await api("/auth/login", { json: { email, password } })).accessToken;

const me = await api("/auth/me");
if (me.role === "Admin") {
  fail("Admin accounts cannot create spots. Sign in with a regular account.");
}

const existing = await myNames();
let created = 0;

for (const spot of spots) {
  if (existing.has(spot.name.trim().toLowerCase())) {
    console.log(`- skipped (already exists): ${spot.name}`);
    continue;
  }

  const photoUrls = [];
  for (const photo of spot.photos) {
    const form = new FormData();
    form.append("file", new Blob([await readFile(resolve(baseDir, photo))]), basename(photo));
    photoUrls.push((await api("/photos", { form })).url);
  }

  const { name, description, category, latitude, longitude } = spot;
  await api("/spots/", { json: { name, description, category, latitude, longitude, photoUrls } });
  created++;
  console.log(`+ created: ${name}`);
}

console.log(`Done. Created ${created} spot(s). Approve them from the admin panel.`);

async function validate(list) {
  if (!Array.isArray(list) || list.length === 0) fail("The file must contain a non-empty list.");

  const errors = [];
  for (const [i, s] of list.entries()) {
    const where = `#${i + 1} ${s.name ?? ""}`.trim();
    const check = (ok, message) => ok || errors.push(`${where}: ${message}`);

    check(s.name?.trim() && s.name.length <= 100, "name is required, up to 100 characters");
    check(s.description?.trim() && s.description.length <= 2000, "description is required, up to 2000 characters");
    check(CATEGORIES.includes(s.category), `category must be one of: ${CATEGORIES.join(", ")}`);
    check(typeof s.latitude === "number" && Math.abs(s.latitude) <= 90, "latitude must be a number between -90 and 90");
    check(typeof s.longitude === "number" && Math.abs(s.longitude) <= 180, "longitude must be a number between -180 and 180");

    const photos = Array.isArray(s.photos) ? s.photos : [];
    check(photos.length >= 1 && photos.length <= 5, "photos must list 1 to 5 files");
    for (const photo of photos) {
      const info = await stat(resolve(baseDir, photo)).catch(() => null);
      check(info?.isFile(), `photo not found: ${photo}`);
      check(!info || info.size <= MAX_PHOTO_BYTES, `photo is over 10 MB: ${photo}`);
    }
  }

  if (errors.length) fail(errors.join("\n"));
}

async function myNames() {
  const names = new Set();
  for (let page = 1; ; page++) {
    const result = await api(`/spots/mine?page=${page}&pageSize=50`);
    for (const s of result.items) names.add(s.name.trim().toLowerCase());
    if (result.items.length === 0 || page * result.pageSize >= result.totalCount) return names;
  }
}

// GET without a body, POST with `json` or `form`. Waits and retries when rate limited.
async function api(path, { json, form } = {}) {
  for (;;) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (json) headers["Content-Type"] = "application/json";

    const response = await fetch(`${apiUrl}${path}`, {
      method: json || form ? "POST" : "GET",
      headers,
      body: json ? JSON.stringify(json) : form,
    });

    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after")) || 60;
      console.log(`  rate limited, waiting ${seconds}s...`);
      await new Promise((done) => setTimeout(done, seconds * 1000));
      continue;
    }

    // The access token is short-lived; a long import signs in again and carries on.
    if (response.status === 401 && token && path !== "/auth/login") {
      token = null;
      token = (await api("/auth/login", { json: { email, password } })).accessToken;
      continue;
    }

    if (!response.ok) fail(`${path} failed with ${response.status}: ${await response.text()}`);
    return response.json();
  }
}

async function ask(question, { hidden = false } = {}) {
  // readline echoes what is typed to its output, so for a password that output goes quiet
  // right after the question itself has been written.
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const answer = rl.question(question);
  muted = hidden;
  const value = await answer;
  rl.close();
  if (hidden) process.stdout.write("\n");
  return value.trim();
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
