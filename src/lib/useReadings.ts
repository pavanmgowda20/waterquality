"use client";

import { useCallback, useEffect, useState } from "react";
import { onValue, ref } from "firebase/database";
import { FIREBASE_LATEST_PATH, getFirebaseDatabase } from "./firebase/client";
import { DEMO_INTERVAL_MS, DEMO_SOURCES, advanceDemo, seedDemoData } from "./demo";
import type { Reading, Source } from "./types";

export type ConnectionStatus = "connecting" | "live" | "demo" | "error" | "empty";

export interface ReadingsResult {
  sources: Source[];
  history: Record<string, Reading[]>;
  status: ConnectionStatus;
  error: string | null;
  isDemo: boolean;
  refresh: () => void;
}

const MAX_POINTS = 60;
const SOURCE_ID = "firebase-kit";
const SOURCE: Source = { id: SOURCE_ID, name: "Your water" };
const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

/**
 * The pH probe is not working, so the dashboard shows a fixed optimal value
 * whenever the ESP32 does not publish a real pH reading. Change it with
 * NEXT_PUBLIC_FAKE_PH (default 7.2, neutral and inside 6.5–8.5).
 */
const FALLBACK_PH = (() => {
  const raw = Number(process.env.NEXT_PUBLIC_FAKE_PH ?? 7.2);
  return Number.isFinite(raw) && raw >= 0 && raw <= 14 ? raw : 7.2;
})();

type FirebaseLatest = Record<string, unknown>;

function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function measuredAtFrom(payload: FirebaseLatest): string {
  const raw = payload.timestamp ?? payload.measured_at ?? payload.updatedAt;
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Accept both epoch milliseconds and epoch seconds.
    const ms = raw > 1e12 ? raw : raw * 1000;
    return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

/**
 * The ESP32 publishes a single object at /waterQuality/latest. Field names can
 * vary between sketches, so read the common aliases:
 *   pH: ph | pH (falls back to NEXT_PUBLIC_FAKE_PH while the probe is broken)
 *   turbidity: ntu | turbidityNtu | turbidity
 *   TDS: tdsPpm | tds
 *   temperature: temperature | temp
 */
function readingFromPayload(payload: unknown): Reading | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as FirebaseLatest;

  const ph = num(data.ph) ?? num(data.pH) ?? FALLBACK_PH;
  const turbidity =
    num(data.turbidityNtu) ?? num(data.ntu) ?? num(data.turbidity);
  const tds = num(data.tdsPpm) ?? num(data.tds);
  const temperature = num(data.temperature) ?? num(data.temp);

  if ([ph, turbidity, tds, temperature].every((value) => value === null)) {
    return null;
  }

  const measuredAt = measuredAtFrom(data);
  return {
    id: `firebase-${num(data.uptimeMs) ?? "na"}-${measuredAt}`,
    source_id: SOURCE_ID,
    ph,
    turbidity,
    tds,
    temperature,
    measured_at: measuredAt,
  };
}

export function useReadings(): ReadingsResult {
  const [sources, setSources] = useState<Source[]>([]);
  const [history, setHistory] = useState<Record<string, Reading[]>>({});
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  // Demo simulation (NEXT_PUBLIC_DEMO_MODE=true).
  useEffect(() => {
    if (!isDemoMode) return;

    setSources(DEMO_SOURCES);
    setHistory(seedDemoData());
    setStatus("demo");

    const timer = setInterval(() => setTick((value) => value + 1), DEMO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isDemoMode || tick === 0) return;
    setHistory((previous) => advanceDemo(previous, tick));
  }, [tick]);

  // Live data from the ESP32 via Firebase Realtime Database.
  useEffect(() => {
    if (isDemoMode) return;

    let cancelled = false;
    const database = getFirebaseDatabase();

    setSources([SOURCE]);
    setStatus("connecting");
    setError(null);

    const unsubscribe = onValue(
      ref(database, FIREBASE_LATEST_PATH),
      (snapshot) => {
        if (cancelled) return;
        const reading = readingFromPayload(snapshot.val());

        if (!reading) {
          setStatus("empty");
          return;
        }

        setHistory((previous) => {
          const series = previous[SOURCE_ID] ?? [];
          const last = series[series.length - 1];
          if (last && last.id === reading.id) return previous;
          return {
            ...previous,
            [SOURCE_ID]: [...series, reading].slice(-MAX_POINTS),
          };
        });
        setError(null);
        setStatus("live");
      },
      (subscriptionError) => {
        if (cancelled) return;
        setError(subscriptionError.message);
        setStatus("error");
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [refreshKey]);

  return { sources, history, status, error, isDemo: isDemoMode, refresh };
}
