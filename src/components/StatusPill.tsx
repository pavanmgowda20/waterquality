import { cn } from "@/lib/format";
import type { Level, ParamStatus } from "@/lib/water/assess";

const LEVEL_STYLE: Record<Level, { pill: string; dot: string; label: string }> = {
  safe: {
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
    label: "Within limits",
  },
  caution: {
    pill: "border-amber-200 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
    label: "Caution",
  },
  unsafe: {
    pill: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
    label: "Unsafe",
  },
  unknown: {
    pill: "border-slate-200 bg-slate-50 text-slate-600",
    dot: "bg-slate-400",
    label: "No data",
  },
};

export function StatusPill({ level, className }: { level: Level; className?: string }) {
  const style = LEVEL_STYLE[level];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide",
        style.pill,
        className,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          style.dot,
          level === "unsafe" && "animate-pulse",
        )}
      />
      {style.label}
    </span>
  );
}

const DOT_STYLE: Record<ParamStatus, string> = {
  good: "bg-sky-500",
  caution: "bg-amber-500",
  unsafe: "bg-rose-500",
  advisory: "bg-sky-400",
  unknown: "bg-slate-400",
};

export function StatusDot({ status }: { status: ParamStatus }) {
  return (
    <span
      className={cn("h-1.5 w-1.5 rounded-full", DOT_STYLE[status])}
      aria-label={status}
    />
  );
}

export function statusColor(status: ParamStatus): string {
  switch (status) {
    case "good":
      return "#0284c7";
    case "caution":
      return "#f59e0b";
    case "unsafe":
      return "#e11d48";
    case "advisory":
      return "#0ea5e9";
    default:
      return "#94a3b8";
  }
}
