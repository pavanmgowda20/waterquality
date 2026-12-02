import type { Reading, Source } from "./types";

/**
 * Demo mode is only a development aid. It simulates two kits with plausible
 * dynamics so the dashboard, classifier and chatbot can be exercised before
 * the real hardware is wired up. Real readings always come from Supabase.
 */

export const DEMO_INTERVAL_MS = 5000;
const HISTORY_POINTS = 40;
const HISTORY_LIMIT = 60;

type Values = {
  ph: number;
  turbidity: number;
  tds: number;
  temperature: number;
};

interface Profile {
  source: Source;
  base: Values;
  vol: Values;
  /** Source B drifts into unsafe territory for ~60 s in every 200 s. */
  episode?: Partial<Values>;
}

const PROFILES: Profile[] = [
  {
    source: {
      id: "source-a",
      name: "River Intake",
      location: "Upstream · Site A",
    },
    base: { ph: 7.22, turbidity: 0.68, tds: 312, temperature: 24.3 },
    vol: { ph: 0.015, turbidity: 0.05, tds: 2.5, temperature: 0.12 },
  },
  {
    source: {
      id: "source-b",
      name: "Borewell",
      location: "Downstream · Site B",
    },
    base: { ph: 8.58, turbidity: 2.9, tds: 1240, temperature: 27.8 },
    vol: { ph: 0.03, turbidity: 0.22, tds: 8, temperature: 0.2 },
    episode: { ph: 0.45, turbidity: 4.3, tds: 110, temperature: 0.4 },
  },
];

export const DEMO_SOURCES: Source[] = PROFILES.map((p) => p.source);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function buildReading(
  profile: Profile,
  previous: Reading | undefined,
  tick: number,
  measuredAt: string,
): Reading {
  const target: Values = { ...profile.base };
  if (profile.episode && tick % 40 >= 28) {
    for (const key of Object.keys(profile.episode) as (keyof Values)[]) {
      target[key] += profile.episode[key] ?? 0;
    }
  }

  const last: Values = previous
    ? {
        ph: previous.ph ?? profile.base.ph,
        turbidity: previous.turbidity ?? profile.base.turbidity,
        tds: previous.tds ?? profile.base.tds,
        temperature: previous.temperature ?? profile.base.temperature,
      }
    : profile.base;

  const pull = (key: keyof Values) =>
    last[key] + (target[key] - last[key]) * 0.3 + (Math.random() - 0.5) * 2 * profile.vol[key];

  const temperatureDrift = Math.sin(tick / 15) * 0.25;

  return {
    id: `demo-${profile.source.id}-${tick}`,
    source_id: profile.source.id,
    ph: clamp(pull("ph"), 3, 11),
    turbidity: clamp(pull("turbidity"), 0, 40),
    tds: clamp(pull("tds"), 40, 4000),
    temperature: clamp(pull("temperature") + temperatureDrift, 8, 40),
    measured_at: measuredAt,
  };
}

export function seedDemoData(): Record<string, Reading[]> {
  const now = Date.now();
  const result: Record<string, Reading[]> = {};

  for (const profile of PROFILES) {
    const history: Reading[] = [];
    for (let i = HISTORY_POINTS; i >= 1; i -= 1) {
      history.push(
        buildReading(
          profile,
          history[history.length - 1],
          -i,
          new Date(now - i * DEMO_INTERVAL_MS).toISOString(),
        ),
      );
    }
    result[profile.source.id] = history;
  }

  return result;
}

export function advanceDemo(
  previous: Record<string, Reading[]>,
  tick: number,
): Record<string, Reading[]> {
  const now = new Date().toISOString();
  const next: Record<string, Reading[]> = { ...previous };

  for (const profile of PROFILES) {
    const existing = previous[profile.source.id] ?? [];
    const reading = buildReading(profile, existing[existing.length - 1], tick, now);
    next[profile.source.id] = [...existing, reading].slice(-HISTORY_LIMIT);
  }

  return next;
}
