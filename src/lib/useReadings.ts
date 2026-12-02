"use client";

import { useCallback, useEffect, useState } from "react";
import { limitToLast, onValue, orderByChild, query, ref, runTransaction } from "firebase/database";
import {
  FIREBASE_HISTORY_PATH,
  FIREBASE_LATEST_PATH,
  getFirebaseDatabase,
} from "./firebase/client";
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

/** Stable key so a sample is stored once, even after a page reload. */
function keyFor(data: FirebaseLatest): string {
  const uptime = num(data.uptimeMs);
  if (uptime !== null) return `u${Math.round(uptime)}`;
  const timestamp = num(data.timestamp);
  if (timestamp !== null) return `t${Math.round(timestamp)}`;
  return `s${Date.now()}`;
}

/**
 * The ESP32 publishes a single object at /waterQuality/latest. Field names can
 * vary between sketches, so read the common aliases:
 *   pH: ph | pH (falls back to NEXT_PUBLIC_FAKE_PH while the probe is broken)
 *   turbidity: ntu | turbidityNtu | turbidity
 *   TDS: tdsPpm | tds
 *   temperature: temperature | temp
 */
function readingFromData(data: FirebaseLatest, key: string): Reading | null {
  const ph = num(data.ph) ?? num(data.pH) ?? FALLBACK_PH;
  const turbidity = num(data.turbidityNtu) ?? num(data.ntu) ?? num(data.turbidity);
  const tds = num(data.tdsPpm) ?? num(data.tds);
  const temperature = num(data.temperature) ?? num(data.temp);

  if ([ph, turbidity, tds, temperature].every((value) => value === null)) {
    return null;
  }

  return {
    id: `firebase-${key}`,
    source_id: SOURCE_ID,
    ph,
    turbidity,
    tds,
    temperature,
    measured_at: measuredAtFrom(data),
  };
}

function readingsFromHistory(value: unknown): Reading[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([key, raw]) => {
      if (!raw || typeof raw !== "object") return [];
      const reading = readingFromData(raw as FirebaseLatest, key);
      return reading ? [reading] : [];
    })
    .sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at));
}

function mergeSeries(current: Reading[], incoming: Reading[]): Reading[] {
  const byId = new Map<string, Reading>();
  for (const reading of [...current, ...incoming]) {
    byId.set(String(reading.id ?? reading.measured_at), reading);
  }
  return [...byId.values()]
    .sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at))
    .slice(-MAX_POINTS);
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

    const stopHistory = onValue(
      query(
        ref(database, FIREBASE_HISTORY_PATH),
        orderByChild("measured_at"),
        limitToLast(MAX_POINTS),
      ),
      (snapshot) => {
        if (cancelled) return;
        const stored = readingsFromHistory(snapshot.val());
        if (!stored.length) return;
        setHistory((previous) => ({
          ...previous,
          [SOURCE_ID]: mergeSeries(previous[SOURCE_ID] ?? [], stored),
        }));
      },
      (historyError) => {
        console.warn("[firebase] could not read stored readings:", historyError.message);
      },
    );

    const stopLatest = onValue(
      ref(database, FIREBASE_LATEST_PATH),
      (snapshot) => {
        if (cancelled) return;
        const payload = snapshot.val();
        if (!payload || typeof payload !== "object") {
          setStatus("empty");
          return;
        }

        const data = payload as FirebaseLatest;
        const key = keyFor(data);
        const reading = readingFromData(data, key);
        if (!reading) {
          setStatus("empty");
          return;
        }

        setHistory((previous) => ({
          ...previous,
          [SOURCE_ID]: mergeSeries(previous[SOURCE_ID] ?? [], [reading]),
        }));
        setError(null);
        setStatus("live");

        // Append to the persistent history table. The transaction keeps the
        // first-seen record if this sample was already stored.
        void runTransaction(ref(database, `${FIREBASE_HISTORY_PATH}/${key}`), (current) =>
          current ?? {
            ph: reading.ph,
            turbidity: reading.turbidity,
            tds: reading.tds,
            temperature: reading.temperature,
            measured_at: reading.measured_at,
          },
        ).catch((writeError: Error) => {
          console.warn("[firebase] could not store reading:", writeError.message);
        });
      },
      (subscriptionError) => {
        if (cancelled) return;
        setError(subscriptionError.message);
        setStatus("error");
      },
    );

    return () => {
      cancelled = true;
      stopHistory();
      stopLatest();
    };
  }, [refreshKey]);

  return { sources, history, status, error, isDemo: isDemoMode, refresh };
}
