"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatPanel } from "@/components/ChatPanel";
import { Recommendations } from "@/components/Recommendations";
import { SourceCard } from "@/components/SourceCard";
import { clockTime, cn, timeAgo } from "@/lib/format";
import { useReadings, type ConnectionStatus } from "@/lib/useReadings";
import { assessReading } from "@/lib/water/assess";
import type { DashboardSnapshot } from "@/lib/water/view";

export default function Dashboard() {
  const { sources, history, status, error, isDemo, refresh } = useReadings();
  const [now, setNow] = useState(0);
  const [pending, setPending] = useState<{ question: string; nonce: number } | null>(null);
  const nonceRef = useRef(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const snapshots = useMemo<DashboardSnapshot[]>(() => {
    return sources
      .map((source) => {
        const series = history[source.id] ?? [];
        const latest = series[series.length - 1];
        if (!latest) return null;
        return {
          source,
          latest,
          history: series,
          assessment: assessReading(latest),
        };
      })
      .filter((snapshot): snapshot is DashboardSnapshot => snapshot !== null);
  }, [sources, history]);

  const ask = useCallback((question: string) => {
    nonceRef.current += 1;
    setPending({ question, nonce: nonceRef.current });
  }, []);

  const latestTimestamp = snapshots.reduce<string | null>((latest, snapshot) => {
    const measured = snapshot.assessment.measuredAt;
    if (!measured) return latest;
    if (!latest) return measured;
    return Date.parse(measured) > Date.parse(latest) ? measured : latest;
  }, null);

  const unsafe = snapshots.filter((s) => s.assessment.level === "unsafe");
  const irrigated = snapshots.length
    ? snapshots.reduce((sum, s) => sum + s.history.length, 0)
    : 0;

  return (
    <div className="mx-auto max-w-[1560px] px-4 pb-8 pt-5 sm:px-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-aqua/25 to-sky-500/10 text-aqua ring-1 ring-aqua/25">
            <DropIcon />
          </div>
          <div>
            <h1 className="text-[19px] font-semibold leading-tight tracking-tight">
              AquaSentinel
            </h1>
            <p className="text-[11px] text-muted">
              Live water quality · safe/unsafe classification · treatment guidance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="label">Last sample</p>
            <p className="text-[11px] text-slate-300">
              {latestTimestamp
                ? `${timeAgo(latestTimestamp, now)} · ${clockTime(latestTimestamp)}`
                : "—"}
            </p>
          </div>
          <ConnectionBadge status={status} isDemo={isDemo} />
          <button
            type="button"
            onClick={refresh}
            aria-label="Refresh data"
            title="Refresh data"
            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300 transition-all hover:border-white/20 hover:text-white active:rotate-180"
          >
            <RefreshIcon />
          </button>
        </div>
      </header>

      {isDemo ? <DemoBanner /> : null}

      {error ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-rose-400/25 bg-rose-500/[0.07] px-4 py-3"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div className="text-[12px] leading-relaxed text-rose-100/90">
            <strong className="font-semibold">Supabase error.</strong> {error}
            <button
              type="button"
              onClick={refresh}
              className="ml-2 underline decoration-rose-300/40 underline-offset-2 hover:text-white"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {unsafe.length > 0 ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-rose-400/25 bg-rose-500/[0.07] px-4 py-3"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div className="text-[12px] leading-relaxed text-rose-100/90">
            <strong className="font-semibold">
              {unsafe.map((s) => s.source.name).join(" and ")}
            </strong>{" "}
            {unsafe.length > 1 ? "are" : "is"} outside permissible drinking-water
            limits right now. Review the treatment plan before use.
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          {snapshots.length ? (
            <div
              className={cn(
                "grid gap-6",
                snapshots.length > 1 ? "lg:grid-cols-2" : "max-w-2xl",
              )}
            >
              {snapshots.map((snapshot) => (
                <SourceCard
                  key={snapshot.source.id}
                  snapshot={snapshot}
                  now={now}
                  onAsk={ask}
                />
              ))}
            </div>
          ) : status === "empty" ? (
            <EmptyPanel />
          ) : status === "error" ? (
            <ErrorPanel message={error} onRetry={refresh} />
          ) : (
            <SkeletonCards />
          )}
        </div>

        <aside className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <div className="xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)]">
            <ChatPanel
              snapshots={snapshots}
              pending={pending}
              className="h-[70vh] min-h-[420px] xl:h-full"
            />
          </div>
        </aside>

        {snapshots.length ? (
          <div className="min-w-0 xl:col-start-1 xl:row-start-2">
            <Recommendations snapshots={snapshots} onAsk={ask} />
          </div>
        ) : null}
      </div>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-[10px] text-slate-500">
        <p>
          Limits: BIS 10500:2012 desirable / permissible · WHO GDWQ. Physicochemical
          sensors only — pathogens and heavy metals need lab testing.
        </p>
        <p>
          {snapshots.length} source{snapshots.length === 1 ? "" : "s"} ·{" "}
          {irrigated} samples buffered
        </p>
      </footer>
    </div>
  );
}

function ConnectionBadge({
  status,
  isDemo,
}: {
  status: ConnectionStatus;
  isDemo: boolean;
}) {
  const resolved: ConnectionStatus = isDemo && status === "demo" ? "demo" : status;
  const map: Record<ConnectionStatus, { label: string; classes: string; dot: string }> = {
    live: {
      label: "Live",
      classes: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
      dot: "bg-emerald-400 animate-pulse",
    },
    demo: {
      label: "Demo data",
      classes: "border-amber-400/25 bg-amber-400/10 text-amber-300",
      dot: "bg-amber-400",
    },
    connecting: {
      label: "Connecting",
      classes: "border-slate-500/30 bg-slate-500/10 text-slate-300",
      dot: "bg-slate-400 animate-pulse",
    },
    empty: {
      label: "No readings",
      classes: "border-amber-400/25 bg-amber-400/10 text-amber-300",
      dot: "bg-amber-400",
    },
    error: {
      label: "Error",
      classes: "border-rose-400/25 bg-rose-400/10 text-rose-300",
      dot: "bg-rose-400",
    },
  };
  const style = map[resolved];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium",
        style.classes,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {style.label}
    </span>
  );
}

function DemoBanner() {
  return (
    <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-2.5 text-[11.5px] leading-relaxed text-amber-100/90">
      <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
      <p>
        <strong className="font-semibold">Demo mode.</strong> These readings are
        simulated in your browser so the UI can be reviewed. Add{" "}
        <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
        (see README) to stream live kit data instead.
      </p>
    </div>
  );
}

function SkeletonCards() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[0, 1].map((index) => (
        <div key={index} className="panel animate-pulse p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="h-2 w-24 rounded bg-white/10" />
              <div className="h-4 w-32 rounded bg-white/10" />
              <div className="h-3 w-20 rounded bg-white/5" />
            </div>
            <div className="h-[74px] w-[74px] rounded-full bg-white/5" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2.5">
            {[0, 1, 2, 3].map((tile) => (
              <div key={tile} className="h-[74px] rounded-xl bg-white/[0.03]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ErrorPanel({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <section className="panel p-8">
      <p className="label">Connection problem</p>
      <h2 className="mt-2 text-lg font-semibold">Could not load readings</h2>
      <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-slate-400">
        {message ?? "The request to Supabase failed."} Check the project URL, the anon
        key, and that the <code className="font-mono text-[11px]">readings</code> table
        exists.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg border border-aqua/25 bg-aqua/[0.08] px-3.5 py-1.5 text-[12px] font-medium text-aqua transition-colors hover:bg-aqua/[0.14]"
      >
        Try again
      </button>
    </section>
  );
}

function EmptyPanel() {
  const curl = `curl -X POST http://localhost:3000/api/ingest \\
  -H "Content-Type: application/json" \\
  -H "x-device-token: $INGEST_TOKEN" \\
  -d '{"source_id":"source-a","source_name":"River Intake",
       "ph":7.2,"turbidity":0.8,"tds":310,"temperature":24.5}'`;

  return (
    <section className="panel p-6 sm:p-8">
      <div className="grid gap-7 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <p className="label">Waiting for data</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">
            Supabase is connected — no readings yet
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
            Your dashboard is pointed at the database, but the kits have not posted
            anything. Three steps to get the first sample on screen.
          </p>
          <ol className="mt-4 space-y-2.5 text-[12.5px] leading-relaxed text-slate-300">
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">01</span>
              Run <code className="font-mono text-[11px]">supabase/schema.sql</code> in
              the Supabase SQL editor.
            </li>
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">02</span>
              Set <code className="font-mono text-[11px]">SUPABASE_SERVICE_ROLE_KEY</code>{" "}
              and <code className="font-mono text-[11px]">INGEST_TOKEN</code> in{" "}
              <code className="font-mono text-[11px]">.env.local</code>.
            </li>
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">03</span>
              POST one reading from the kit (or the curl below) and it will appear via
              realtime.
            </li>
          </ol>
        </div>
        <div className="min-w-0">
          <pre className="h-full overflow-x-auto rounded-xl border border-white/[0.07] bg-black/40 p-4 font-mono text-[10.5px] leading-relaxed text-slate-300">
            {curl}
          </pre>
        </div>
      </div>
    </section>
  );
}

function DropIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3.2c3.2 3.5 6 7.1 6 10.2a6 6 0 0 1-12 0c0-3.1 2.8-6.7 6-10.2Z" />
      <path d="M9 13.6c.4 1.3 1.4 2.2 2.7 2.4" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6" />
    </svg>
  );
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}
