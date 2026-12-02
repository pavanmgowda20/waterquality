"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatPanel } from "@/components/ChatPanel";
import { ReadingsTable } from "@/components/ReadingsTable";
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
    // One simple reading view: show whichever source has the newest sample.
    let focus: DashboardSnapshot | null = null;
    for (const source of sources) {
      const series = history[source.id] ?? [];
      const latest = series[series.length - 1];
      if (!latest) continue;
      if (!focus || Date.parse(latest.measured_at) > Date.parse(focus.latest.measured_at)) {
        focus = {
          source,
          latest,
          history: series,
          assessment: assessReading(latest),
        };
      }
    }
    return focus ? [focus] : [];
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
  const samples = snapshots[0]?.history.length ?? 0;

  return (
    <div className="mx-auto max-w-[1560px] px-4 pb-8 pt-5 sm:px-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-sky-100 to-white text-aqua ring-1 ring-sky-200">
            <DropIcon />
          </div>
          <div>
            <h1 className="text-[19px] font-semibold leading-tight tracking-tight">
              AquaSentinel
            </h1>
            <p className="text-[11px] text-muted">
              Live water quality · updated automatically
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="label">Last sample</p>
            <p className="text-[11px] text-slate-600">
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
            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-all hover:border-slate-300 hover:text-slate-900 active:rotate-180"
          >
            <RefreshIcon />
          </button>
        </div>
      </header>

      {isDemo ? <DemoBanner /> : null}

      {error ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div className="text-[12px] leading-relaxed text-rose-700">
            <strong className="font-semibold">Live data error.</strong> {error}
            <button
              type="button"
              onClick={refresh}
              className="ml-2 underline decoration-rose-300 underline-offset-2 hover:text-rose-900"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {unsafe.length > 0 ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div className="text-[12px] leading-relaxed text-rose-700">
            <strong className="font-semibold">Your water</strong> is outside
            permissible drinking-water limits right now. Review the treatment plan
            before use.
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          {snapshots.length ? (
            <div className="max-w-4xl space-y-6">
              {snapshots.map((snapshot) => (
                <div key={snapshot.source.id} className="space-y-6">
                  <SourceCard snapshot={snapshot} now={now} onAsk={ask} />
                  <ReadingsTable readings={snapshot.history} />
                </div>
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

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-[10px] text-slate-500">
        <p>
          Limits: BIS 10500:2012 desirable / permissible · WHO GDWQ. Physicochemical
          sensors only — pathogens and heavy metals need lab testing.
        </p>
        <p>
          {samples} sample{samples === 1 ? "" : "s"} buffered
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
      classes: "border-emerald-200 bg-emerald-50 text-emerald-700",
      dot: "bg-emerald-500 animate-pulse",
    },
    demo: {
      label: "Demo data",
      classes: "border-amber-200 bg-amber-50 text-amber-700",
      dot: "bg-amber-500",
    },
    connecting: {
      label: "Connecting",
      classes: "border-slate-200 bg-slate-50 text-slate-600",
      dot: "bg-slate-400 animate-pulse",
    },
    empty: {
      label: "No readings",
      classes: "border-amber-200 bg-amber-50 text-amber-700",
      dot: "bg-amber-500",
    },
    error: {
      label: "Error",
      classes: "border-rose-200 bg-rose-50 text-rose-700",
      dot: "bg-rose-500",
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
    <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
      <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
      <p>
        <strong className="font-semibold">Demo mode.</strong> These readings are
        simulated in your browser so the UI can be reviewed. Remove{" "}
        <code className="font-mono text-[10.5px]">NEXT_PUBLIC_DEMO_MODE</code> (or set
        it to <code className="font-mono text-[10.5px]">false</code>) to stream the
        live values from the Firebase Realtime Database instead.
      </p>
    </div>
  );
}

function SkeletonCards() {
  return (
    <div className="max-w-4xl">
      <div className="panel animate-pulse p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-slate-200/80" />
            <div className="h-3 w-52 rounded bg-slate-100" />
          </div>
          <div className="h-[74px] w-[74px] rounded-full bg-slate-100" />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((tile) => (
            <div key={tile} className="h-[104px] rounded-xl bg-slate-100" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ErrorPanel({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <section className="panel p-8">
      <p className="label">Connection problem</p>
      <h2 className="mt-2 text-lg font-semibold">Could not load readings</h2>
      <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-slate-600">
        {message ?? "The Firebase Realtime Database request failed."} Check the database
        URL and that the ESP32 is publishing to{" "}
        <code className="font-mono text-[11px]">waterQuality/latest</code>.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-[12px] font-medium text-aqua transition-colors hover:bg-sky-100"
      >
        Try again
      </button>
    </section>
  );
}

function EmptyPanel() {
  const sample = `{
  "ph": 7.2,
  "turbidity": 0.8,
  "tds": 310,
  "temperature": 24.5
}`;

  return (
    <section className="panel p-6 sm:p-8">
      <div className="grid gap-7 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <p className="label">Waiting for data</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">
            Firebase is connected — no readings yet
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            The dashboard is listening to the Realtime Database, but the kit has not
            published anything yet. Three steps to get the first sample on screen.
          </p>
          <ol className="mt-4 space-y-2.5 text-[12.5px] leading-relaxed text-slate-700">
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">01</span>
              Power the ESP32 and confirm it joins Wi-Fi.
            </li>
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">02</span>
              Let it write a JSON object to{" "}
              <code className="font-mono text-[11px]">waterQuality/latest</code> with
              <code className="ml-1 font-mono text-[11px]">ph</code>,{" "}
              <code className="font-mono text-[11px]">turbidity</code>,{" "}
              <code className="font-mono text-[11px]">tds</code> and{" "}
              <code className="font-mono text-[11px]">temperature</code>.
            </li>
            <li>
              <span className="mr-2 font-mono text-[11px] text-aqua">03</span>
              Keep the database rules readable for the web client; the dashboard
              updates automatically on every write.
            </li>
          </ol>
        </div>
        <div className="min-w-0">
          <pre className="h-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-[10.5px] leading-relaxed text-slate-700">
            {sample}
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
