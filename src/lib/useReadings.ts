"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_INTERVAL_MS, DEMO_SOURCES, advanceDemo, seedDemoData } from "./demo";
import { getSupabase, isDemoMode } from "./supabase/client";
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

export function useReadings(): ReadingsResult {
  const [sources, setSources] = useState<Source[]>([]);
  const [history, setHistory] = useState<Record<string, Reading[]>>({});
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // Start part-way into the simulation cycle so the first unsafe episode
  // (turbidity spike on source B) arrives shortly after the page loads.
  const tickRef = useRef(26);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!isDemoMode) return;

    setSources(DEMO_SOURCES);
    setHistory(seedDemoData());
    setStatus("demo");

    const timer = setInterval(() => {
      tickRef.current += 1;
      setHistory((prev) => advanceDemo(prev, tickRef.current));
    }, DEMO_INTERVAL_MS);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (isDemoMode) return;

    let cancelled = false;
    const supabase = getSupabase();

    async function load(silent: boolean) {
      if (!silent) setStatus((current) => (current === "live" ? current : "connecting"));

      const [sourcesResult, readingsResult] = await Promise.all([
        supabase.from("sources").select("*"),
        supabase
          .from("readings")
          .select("*")
          .order("measured_at", { ascending: false })
          .limit(400),
      ]);

      if (cancelled) return;

      if (readingsResult.error) {
        setError(readingsResult.error.message);
        setStatus("error");
        return;
      }

      const grouped: Record<string, Reading[]> = {};
      for (const row of (readingsResult.data ?? []) as Reading[]) {
        if (!grouped[row.source_id]) grouped[row.source_id] = [];
        // Rows arrive newest-first; unshift keeps each series in time order.
        grouped[row.source_id].unshift(row);
      }
      for (const key of Object.keys(grouped)) {
        grouped[key] = grouped[key].slice(-MAX_POINTS);
      }

      let nextSources = (sourcesResult.data ?? []) as Source[];
      if (!nextSources.length) {
        nextSources = Object.keys(grouped).map((id) => ({ id, name: id }));
      }

      setSources(nextSources);
      setHistory(grouped);
      setError(null);
      setStatus(Object.keys(grouped).length ? "live" : "empty");
    }

    void load(false);

    const channel = supabase
      .channel("readings-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "readings" },
        (payload) => {
          const row = payload.new as Reading;
          setSources((prev) =>
            prev.some((source) => source.id === row.source_id)
              ? prev
              : [...prev, { id: row.source_id, name: row.source_id }],
          );
          setHistory((prev) => ({
            ...prev,
            [row.source_id]: [...(prev[row.source_id] ?? []), row].slice(-MAX_POINTS),
          }));
          setStatus("live");
        },
      )
      .subscribe();

    // Realtime can drop on flaky links; this catches up without a page reload.
    const poll = setInterval(() => void load(true), 20_000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [refreshKey]);

  return { sources, history, status, error, isDemo: isDemoMode, refresh };
}
