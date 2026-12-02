"use client";

import { StatusDot } from "@/components/StatusPill";
import { cn } from "@/lib/format";
import type { Level, ParamStatus } from "@/lib/water/assess";
import { recommendTreatments, type Priority } from "@/lib/water/treatment";
import type { DashboardSnapshot } from "@/lib/water/view";

function dotStatus(level: Level): ParamStatus {
  return level === "safe" ? "good" : level;
}

const PRIORITY_STYLE: Record<Priority, string> = {
  immediate: "border-rose-400/25 bg-rose-400/10 text-rose-300",
  recommended: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  routine: "border-slate-500/25 bg-slate-500/10 text-slate-300",
};

export function Recommendations({
  snapshots,
  onAsk,
}: {
  snapshots: DashboardSnapshot[];
  onAsk: (question: string) => void;
}) {
  if (!snapshots.length) return null;

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div>
          <h2 className="text-sm font-semibold">Treatment plan</h2>
          <p className="mt-0.5 text-[11px] text-muted">
            Generated from the latest sample from each source
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-slate-300">
          Rules-based triage
        </span>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {snapshots.map((snapshot) => (
          <SourcePlaybook key={snapshot.source.id} snapshot={snapshot} onAsk={onAsk} />
        ))}
      </div>

      <div className="border-t border-white/[0.06] px-5 py-3">
        <p className="text-[10px] leading-relaxed text-slate-500">
          Guidance is based on physicochemical limits only. Confirm microbiological
          and heavy-metal safety with a laboratory panel before declaring any source
          potable. Replace this rules layer with your trained classifier once the
          1–2 month dataset is labelled.
        </p>
      </div>
    </section>
  );
}

function SourcePlaybook({
  snapshot,
  onAsk,
}: {
  snapshot: DashboardSnapshot;
  onAsk: (question: string) => void;
}) {
  const playbook = recommendTreatments(snapshot.assessment);
  const visible = playbook.treatments.slice(0, 4);

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <StatusDot status={dotStatus(snapshot.assessment.level)} />
        <h3 className="truncate text-xs font-semibold tracking-wide">
          {snapshot.source.name}
        </h3>
        <span className="truncate text-[10px] text-muted">
          {snapshot.assessment.headline}
        </span>
      </div>

      <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">
        {playbook.summary}
      </p>

      <ul className="mt-3 space-y-2">
        {visible.map((treatment) => (
          <li
            key={treatment.id}
            className="rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12px] font-medium leading-snug">
                {treatment.title}
              </p>
              <span
                className={cn(
                  "shrink-0 rounded-full border px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wider",
                  PRIORITY_STYLE[treatment.priority],
                )}
              >
                {treatment.priority}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              {treatment.detail}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {treatment.targets.map((target) => (
                <span
                  key={target}
                  className="rounded-full bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-slate-400"
                >
                  {target}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => onAsk(`Explain the treatment plan for ${snapshot.source.name}`)}
        className="mt-3 text-[11px] font-medium text-aqua/90 transition-colors hover:text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua/60"
      >
        Ask the assistant about this plan →
      </button>
    </div>
  );
}
