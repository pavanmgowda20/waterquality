import type { ParameterKey, Reading } from "@/lib/types";
import {
  PARAMETERS,
  PARAMETER_ORDER,
} from "./standards";

export type Level = "safe" | "caution" | "unsafe" | "unknown";
export type ParamStatus = "good" | "caution" | "unsafe" | "advisory" | "unknown";

export interface ParamAssessment {
  key: ParameterKey;
  label: string;
  unit: string;
  value: number | null;
  display: string;
  status: ParamStatus;
  limitText: string;
  note: string;
  description: string;
}

export interface Assessment {
  level: Level;
  /** 0–100 heuristic "sensor score", not a regulatory index. */
  score: number;
  headline: string;
  subline: string;
  params: ParamAssessment[];
  reasons: string[];
  advisories: string[];
  measuredAt: string | null;
}

const LEVEL_COPY: Record<Level, { headline: string; subline: string }> = {
  safe: {
    headline: "Within drinking-water limits",
    subline: "Every monitored parameter is inside the desirable range.",
  },
  caution: {
    headline: "Use with caution",
    subline: "One or more parameters are outside desirable limits but still within permissible limits.",
  },
  unsafe: {
    headline: "Treatment required",
    subline: "At least one parameter is outside the permissible limit for drinking water.",
  },
  unknown: {
    headline: "No readings yet",
    subline: "Waiting for the sensor kit to send its first sample.",
  },
};

export const MICRO_NOTE =
  "Sensor-based assessment only. Bacteria, viruses and dissolved chemical contaminants need laboratory testing.";

export function formatValue(key: ParameterKey, value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  const p = PARAMETERS[key];
  return value.toFixed(p.decimals);
}

interface Band {
  status: ParamStatus;
  severity: number;
}

function classifyBand(value: number, key: ParameterKey): Band {
  const p = PARAMETERS[key];
  const [accMin, accMax] = p.acceptable;
  const [permMin, permMax] = p.permissible;

  if (p.advisory) {
    return value < accMin || value > accMax
      ? { status: "advisory", severity: 0 }
      : { status: "good", severity: 0 };
  }

  if (value >= accMin && value <= accMax) {
    return { status: "good", severity: 0 };
  }

  if (value >= permMin && value <= permMax) {
    const gap = value < accMin ? accMin - permMin : permMax - accMax;
    const distance = value < accMin ? accMin - value : value - accMax;
    return {
      status: "caution",
      severity: gap > 0 ? Math.min(distance / gap, 1) : 0.5,
    };
  }

  const overflowBand = value < permMin ? accMin - permMin : permMax - accMax;
  const overflow = value < permMin ? permMin - value : value - permMax;
  const extra = overflowBand > 0 ? Math.min(overflow / overflowBand, 1) : 0.5;
  return { status: "unsafe", severity: 1 + extra };
}

function reasonFor(
  key: ParameterKey,
  value: number,
  status: ParamStatus,
): string | null {
  const p = PARAMETERS[key];
  const v = formatValue(key, value);

  if (status === "good") return null;

  if (key === "ph") {
    if (status === "caution") {
      return value < p.acceptable[0]
        ? `pH ${v} is slightly acidic — below the 6.5–8.5 range. Low pH can corrode pipes and make disinfection less effective.`
        : `pH ${v} is slightly alkaline — above the 6.5–8.5 range. Scale formation and weaker disinfection are likely.`;
    }
    return `pH ${v} is outside the operational tolerance of 6.0–9.2, which is aggressive enough to be a health and plumbing concern.`;
  }

  if (key === "turbidity") {
    if (status === "caution") {
      return `Turbidity ${v} NTU is above the 1 NTU desirable limit (still under the 5 NTU maximum). Suspended particles can shield microbes from chlorine and UV.`;
    }
    return `Turbidity ${v} NTU exceeds the 5 NTU maximum permissible limit. The water is visibly cloudy and disinfection cannot be trusted at this level.`;
  }

  if (key === "tds") {
    if (status === "caution") {
      return `TDS ${v} mg/L is above the 500 mg/L desirable limit but within the 2,000 mg/L permissible limit. Expect a mineral or salty taste; check for salinity ingress.`;
    }
    return `TDS ${v} mg/L is above the 2,000 mg/L permissible limit. The water is not suitable for drinking without reverse osmosis or an alternate low-TDS source.`;
  }

  return value > p.acceptable[1]
    ? `Water temperature ${v} °C is above the 30 °C comfort range. Warm water encourages biofilm growth and tastes flat.`
    : `Water temperature ${v} °C is below the 10 °C comfort range. Very cold water can mask taste problems and stresses treatment processes.`;
}

export function assessReading(reading: Reading): Assessment {
  const params: ParamAssessment[] = PARAMETER_ORDER.map((key) => {
    const value = reading[key];
    const p = PARAMETERS[key];
    const band: Band =
      value === null || Number.isNaN(value)
        ? { status: "unknown", severity: 0 }
        : classifyBand(value, key);
    return {
      key,
      label: p.label,
      unit: p.unit,
      value,
      display: formatValue(key, value),
      status: band.status,
      limitText: p.limitText,
      note: value === null ? "No reading" : (reasonFor(key, value, band.status) ?? ""),
      description: p.description,
    };
  });

  const evaluated = params.filter((p) => p.status !== "unknown");
  const reasons: string[] = [];
  const advisories: string[] = [];
  let deduction = 0;

  for (const p of params) {
    if (p.value === null) continue;
    const band = classifyBand(p.value, p.key);
    if (p.key === "temperature") {
      if (band.status === "advisory") advisories.push(p.note);
      continue;
    }
    if (band.status === "caution") deduction += 10 + 12 * band.severity;
    if (band.status === "unsafe") deduction += 30 + 24 * Math.min(band.severity - 1, 1);
    if (p.note) reasons.push(p.note);
  }

  let level: Level = "safe";
  if (evaluated.length === 0) level = "unknown";
  else if (params.some((p) => p.status === "unsafe")) level = "unsafe";
  else if (params.some((p) => p.status === "caution")) level = "caution";

  const score =
    level === "unknown"
      ? 0
      : Math.max(0, Math.min(100, Math.round(100 - deduction)));

  const copy =
    level === "safe" && evaluated.length === 0
      ? LEVEL_COPY.unknown
      : LEVEL_COPY[level];

  return {
    level,
    score,
    headline: copy.headline,
    subline: copy.subline,
    params,
    reasons,
    advisories,
    measuredAt: reading.measured_at ?? null,
  };
}

export function levelColor(level: Level): string {
  switch (level) {
    case "safe":
      return "#10b981";
    case "caution":
      return "#f59e0b";
    case "unsafe":
      return "#e11d48";
    default:
      return "#94a3b8";
  }
}
