"use client";

import { ScoreRing } from "@/components/ScoreRing";
import { StatusDot, StatusPill } from "@/components/StatusPill";
import { cn, timeAgo } from "@/lib/format";
import { levelColor } from "@/lib/water/assess";
import type { DashboardSnapshot } from "@/lib/water/view";

interface SourceCardProps {
  snapshot: DashboardSnapshot;
  now: number;
  onAsk: (question: string) => void;
}

export function SourceCard({ snapshot, now, onAsk }: SourceCardProps) {
  const { assessment, history } = snapshot;
  const outOfRange = assessment.params.filter(
    (p) => p.status === "caution" || p.status === "unsafe",
  ).length;

  const topReason =
    assessment.params.find((p) => p.status === "unsafe")?.note ??
    assessment.params.find((p) => p.status === "caution")?.note ??
    "";

  const askQuestion =
    assessment.level === "safe"
      ? "Why is my water safe?"
      : "Why is my water flagged?";

  return (
    <article className="panel overflow-hidden">
      <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill level={assessment.level} />
            <span className="text-[11px] text-muted">
              updated {timeAgo(assessment.measuredAt, now)}
            </span>
          </div>
          <p
            className={cn(
              "mt-2.5 text-[12.5px] leading-relaxed",
              assessment.level === "unsafe"
                ? "text-rose-700"
                : assessment.level === "caution"
                  ? "text-amber-700"
                  : "text-slate-600",
            )}
          >
            {outOfRange === 0
              ? "All readings are within the desirable range."
              : `${outOfRange} of 4 readings need attention — ${topReason}`}
          </p>
        </div>
        <ScoreRing
          score={assessment.score}
          color={levelColor(assessment.level)}
          level={assessment.level === "safe" ? "safe" : assessment.level}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 pb-5 sm:grid-cols-4 sm:px-6">
        {assessment.params.map((param) => (
          <div
            key={param.key}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-4 sm:px-5 sm:py-5"
            title={param.note || param.description}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="label">{param.label}</span>
              <StatusDot status={param.status} />
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="font-mono text-[27px] font-semibold leading-none tracking-tight tabular-nums sm:text-[30px]">
                {param.display}
              </span>
              {param.unit ? (
                <span className="text-[11px] text-muted">{param.unit}</span>
              ) : null}
            </div>
            <p className="mt-2 truncate text-[10px] text-slate-500">{param.limitText}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3.5 sm:px-6">
        <span className="truncate text-[10px] text-slate-500">
          {history.length} samples · BIS 10500
        </span>
        <button
          type="button"
          onClick={() => onAsk(askQuestion)}
          className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-[11px] font-medium text-aqua transition-colors hover:bg-sky-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          Ask why →
        </button>
      </div>
    </article>
  );
}
