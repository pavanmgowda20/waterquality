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
  immediate: "border-rose-200 bg-rose-50 text-rose-700",
  recommended: "border-amber-200 bg-amber-50 text-amber-700",
  routine: "border-slate-200 bg-slate-50 text-slate-600",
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
            Based on your latest sample
          </p>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
          Rules-based triage
        </span>
      </div>

      <div className="grid gap-6 p-5">
        {snapshots.map((snapshot) => (
          <SourcePlaybook key={snapshot.source.id} snapshot={snapshot} onAsk={onAsk} />
        ))}
      </div>

      <div className="border-t border-slate-200 px-5 py-3">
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
          Recommended steps
        </h3>
        <span className="truncate text-[10px] text-muted">
          {snapshot.assessment.headline}
        </span>
      </div>

      <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
        {playbook.summary}
      </p>

      <ul className="mt-3 space-y-2">
        {visible.map((treatment) => (
          <li
            key={treatment.id}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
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
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
              {treatment.detail}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {treatment.targets.map((target) => (
                <span
                  key={target}
                  className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] text-slate-600"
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
        onClick={() => onAsk("Explain my treatment plan")}
        className="mt-3 text-[11px] font-medium text-aqua/90 transition-colors hover:text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua/60"
      >
        Ask the assistant about this plan →
      </button>
    </div>
  );
}
