import type { ParameterKey } from "../types";

/**
 * Thresholds are based on BIS 10500:2012 (drinking water specification) with
 * WHO GDWQ guidance used as a secondary reference. Everything here is
 * deliberately in one place so you can tune it per project / region.
 *
 * `acceptable` = desirable limit, no health concern expected.
 * `permissible` = upper bound allowed when no better source is available.
 *
 * pH has no relaxation in BIS; the 6.0–9.2 band below is an *operational*
 * tolerance used only to separate "caution" from "do not drink", not a
 * regulatory limit. Temperature is advisory only — it has no health-based
 * guideline and never makes water unsafe on its own.
 */
export const PARAMETERS: Record<
  ParameterKey,
  {
    label: string;
    short: string;
    unit: string;
    decimals: number;
    acceptable: [number, number];
    permissible: [number, number];
    advisory?: boolean;
    /** Human-readable limit shown in the UI. */
    limitText: string;
    description: string;
  }
> = {
  ph: {
    label: "pH",
    short: "pH",
    unit: "",
    decimals: 2,
    acceptable: [6.5, 8.5],
    permissible: [6.0, 9.2],
    limitText: "6.5 – 8.5",
    description:
      "Acidity / alkalinity. Outside 6.5–8.5 water becomes corrosive or scaling and disinfection gets less effective.",
  },
  turbidity: {
    label: "Turbidity",
    short: "Turbidity",
    unit: "NTU",
    decimals: 2,
    acceptable: [0, 1],
    permissible: [0, 5],
    limitText: "≤ 1 NTU (max 5)",
    description:
      "Cloudiness from suspended particles. Particles shield bacteria from chlorine and UV, so high turbidity is a risk multiplier.",
  },
  tds: {
    label: "TDS",
    short: "TDS",
    unit: "mg/L",
    decimals: 0,
    acceptable: [0, 500],
    permissible: [0, 2000],
    limitText: "≤ 500 mg/L (max 2000)",
    description:
      "Total dissolved solids — salts, minerals and metals. High TDS affects taste and can indicate contamination or salinity ingress.",
  },
  temperature: {
    label: "Temperature",
    short: "Temp",
    unit: "°C",
    decimals: 1,
    acceptable: [10, 30],
    permissible: [5, 35],
    advisory: true,
    limitText: "10 – 30 °C (advisory)",
    description:
      "Affects taste, dissolved oxygen and microbial growth. Warm water can accelerate biofilm formation.",
  },
};

export const PARAMETER_ORDER: ParameterKey[] = [
  "ph",
  "turbidity",
  "tds",
  "temperature",
];

export const STANDARDS_NOTE =
  "Limits: BIS 10500:2012 desirable/permissible values, with WHO GDWQ guidance. " +
  "These kits measure physicochemical parameters only — they cannot detect bacteria, viruses or chemical contaminants such as arsenic or lead.";

export const STANDARDS_SNAPSHOT = PARAMETER_ORDER.map((key) => {
  const p = PARAMETERS[key];
  return `${p.label}: acceptable ${p.acceptable[0]}–${p.acceptable[1]}${p.unit ? " " + p.unit : ""}, permissible up to ${p.permissible[1]}${p.unit ? " " + p.unit : ""}${p.advisory ? " (advisory)" : ""}`;
}).join("; ");
