"use client";

import { Sparkline } from "@/components/Sparkline";
import { ScoreRing } from "@/components/ScoreRing";
import { StatusDot, StatusPill, statusColor } from "@/components/StatusPill";
import { cn, timeAgo } from "@/lib/format";
import type { ParameterKey } from "@/lib/types";
import { levelColor } from "@/lib/water/assess";
import type { DashboardSnapshot } from "@/lib/water/view";

interface SourceCardProps {
  snapshot: DashboardSnapshot;
  now: number;
  onAsk: (question: string) => void;
}

export function SourceCard({ snapshot, now, onAsk }: SourceCardProps) {
  const { source, assessment, history } = snapshot;
  const outOfRange = assessment.params.filter(
    (p) => p.status === "caution" || p.status === "unsafe",
  ).length;

  const topReason =
    assessment.params.find((p) => p.status === "unsafe")?.note ??
    assessment.params.find((p) => p.status === "caution")?.note ??
    "";

  const askQuestion = `Why is ${source.name} ${
    assessment.level === "safe" ? "safe" : "flagged"
  }?`;

  return (
    <article className="panel overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <p className="label truncate">{source.location ?? "Sensor kit"}</p>
          <h2 className="mt-1 truncate text-lg font-semibold tracking-tight">
            {source.name}
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <StatusPill level={assessment.level} />
            <span className="text-[11px] text-muted">
              updated {timeAgo(assessment.measuredAt, now)}
            </span>
          </div>
        </div>
        <ScoreRing
          score={assessment.score}
          color={levelColor(assessment.level)}
          level={assessment.level === "safe" ? "safe" : assessment.level}
        />
      </div>

      <p
        className={cn(
          "mt-3 px-5 text-[11.5px]",
          assessment.level === "unsafe"
            ? "text-rose-200/90"
            : assessment.level === "caution"
              ? "text-amber-200/90"
              : "text-slate-400",
        )}
      >
        {outOfRange === 0
          ? "All monitored parameters are in the desirable range."
          : `${outOfRange} of 4 parameters need attention — ${topReason}`}
      </p>

      <div className="grid grid-cols-2 gap-2.5 p-5 pt-4">
        {assessment.params.map((param) => (
          <ParamTile
            key={param.key}
            param={param}
            series={history
              .map((reading) => reading[param.key as ParameterKey])
              .filter((v): v is number => typeof v === "number" && Number.isFinite(v))}
          />
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3">
        <span className="truncate text-[10px] text-slate-500">
          {history.length} samples · BIS 10500
        </span>
        <button
          type="button"
          onClick={() => onAsk(askQuestion)}
          className="shrink-0 rounded-full border border-aqua/25 bg-aqua/[0.08] px-3 py-1 text-[11px] font-medium text-aqua transition-colors hover:bg-aqua/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua/60"
        >
          Ask why →
        </button>
      </div>
    </article>
  );
}

function ParamTile({
  param,
  series,
}: {
  param: DashboardSnapshot["assessment"]["params"][number];
  series: number[];
}) {
  return (
    <div
      className="rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2.5 transition-colors hover:border-white/10 hover:bg-white/[0.03]"
      title={param.note || param.description}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="label">{param.label}</span>
        <StatusDot status={param.status} />
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div className="flex items-baseline gap-1">
          <span className="font-mono text-[19px] font-semibold leading-none tabular-nums">
            {param.display}
          </span>
          {param.unit ? (
            <span className="text-[10px] text-muted">{param.unit}</span>
          ) : null}
        </div>
        <Sparkline
          values={series}
          color={statusColor(param.status)}
          width={76}
          height={26}
        />
      </div>
      <p className="mt-1.5 truncate text-[9px] text-slate-500">{param.limitText}</p>
    </div>
  );
}
