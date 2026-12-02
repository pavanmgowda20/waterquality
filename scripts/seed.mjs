/**
 * Seeds Supabase with a realistic batch of readings so the dashboard has
 * something to render immediately after setup.
 *
 *   npm run seed
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local
 * (or the environment). Safe to run repeatedly — it only appends rows.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const root = process.cwd();

function loadEnvFile(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return {};
  const env = {};
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[trimmed.slice(0, index).trim()] = value;
  }
  return env;
}

const fileEnv = { ...loadEnvFile(".env"), ...loadEnvFile(".env.local") };
const env = { ...fileEnv, ...process.env };

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n" +
      "Add them to .env.local, or just run `npm run dev` to use demo mode.",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const profiles = [
  {
    source: { id: "source-a", name: "River Intake", location: "Upstream · Site A" },
    base: { ph: 7.22, turbidity: 0.68, tds: 312, temperature: 24.3 },
    vol: { ph: 0.03, turbidity: 0.08, tds: 5, temperature: 0.2 },
  },
  {
    source: { id: "source-b", name: "Borewell", location: "Downstream · Site B" },
    base: { ph: 8.58, turbidity: 3.0, tds: 1240, temperature: 27.8 },
    vol: { ph: 0.05, turbidity: 0.4, tds: 15, temperature: 0.3 },
  },
];

const SAMPLES = 48;
const SPACING_MS = 30_000;

function series(profile) {
  const rows = [];
  let current = { ...profile.base };
  const start = Date.now() - SAMPLES * SPACING_MS;

  for (let i = 0; i < SAMPLES; i += 1) {
    for (const key of Object.keys(current)) {
      const pull = (profile.base[key] - current[key]) * 0.18;
      const noise = (Math.random() - 0.5) * 2 * profile.vol[key];
      current[key] += pull + noise;
    }
    const diurnal = Math.sin(i / 12) * 0.25;

    rows.push({
      source_id: profile.source.id,
      ph: Number(clamp(current.ph, 3, 11).toFixed(2)),
      turbidity: Number(clamp(current.turbidity, 0, 40).toFixed(2)),
      tds: Math.round(clamp(current.tds, 40, 4000)),
      temperature: Number(clamp(current.temperature + diurnal, 8, 40).toFixed(1)),
      measured_at: new Date(start + i * SPACING_MS).toISOString(),
    });
  }
  return rows;
}

const sources = profiles.map((p) => ({
  ...p.source,
  updated_at: new Date().toISOString(),
}));

const { error: sourceError } = await supabase
  .from("sources")
  .upsert(sources, { onConflict: "id" });

if (sourceError) {
  console.error("Could not upsert sources:", sourceError.message);
  process.exit(1);
}

const readings = profiles.flatMap(series);
const { error: readingError } = await supabase.from("readings").insert(readings);

if (readingError) {
  console.error("Could not insert readings:", readingError.message);
  process.exit(1);
}

console.log(
  `Seeded ${readings.length} readings across ${sources.length} sources. ` +
    "Open the dashboard — it should update within a second.",
);
