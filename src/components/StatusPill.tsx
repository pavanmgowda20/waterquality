import { cn } from "@/lib/format";
import type { Level, ParamStatus } from "@/lib/water/assess";

const LEVEL_STYLE: Record<Level, { pill: string; dot: string; label: string }> = {
  safe: {
    pill: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    dot: "bg-emerald-400",
    label: "Within limits",
  },
  caution: {
    pill: "border-amber-400/25 bg-amber-400/10 text-amber-300",
    dot: "bg-amber-400",
    label: "Caution",
  },
  unsafe: {
    pill: "border-rose-400/25 bg-rose-400/10 text-rose-300",
    dot: "bg-rose-400",
    label: "Unsafe",
  },
  unknown: {
    pill: "border-slate-500/30 bg-slate-500/10 text-slate-300",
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
  good: "bg-aqua",
  caution: "bg-amber-400",
  unsafe: "bg-rose-400",
  advisory: "bg-sky-400",
  unknown: "bg-slate-500",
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
      return "#35e0c5";
    case "caution":
      return "#fbbf24";
    case "unsafe":
      return "#fb7185";
    case "advisory":
      return "#38bdf8";
    default:
      return "#64748b";
  }
}
