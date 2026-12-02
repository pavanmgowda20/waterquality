import type { Assessment } from "./assess";

export type Priority = "immediate" | "recommended" | "routine";

export interface Treatment {
  id: string;
  title: string;
  detail: string;
  priority: Priority;
  targets: string[];
  effect: string;
}

export interface Playbook {
  summary: string;
  treatments: Treatment[];
  monitoring: string[];
}

const PRIORITY_RANK: Record<Priority, number> = {
  immediate: 0,
  recommended: 1,
  routine: 2,
};

/**
 * Rule-based treatment recommendations. This is intentionally explainable:
 * each item is tied to the parameter that triggered it, so the chatbot and the
 * dashboard can justify every suggestion.
 */
export function recommendTreatments(assessment: Assessment): Playbook {
  const treatments: Treatment[] = [];
  const param = (key: Assessment["params"][number]["key"]) =>
    assessment.params.find((p) => p.key === key);

  const ph = param("ph");
  const turbidity = param("turbidity");
  const tds = param("tds");
  const temperature = param("temperature");

  if (ph && (ph.status === "caution" || ph.status === "unsafe")) {
    const urgent = ph.status === "unsafe";
    if ((ph.value ?? 7) < 6.5) {
      treatments.push({
        id: "ph-up",
        title: "Correct acidity with alkali dosing",
        detail:
          "Dose food-grade soda ash or sodium bicarbonate using an inline pH controller to hold 7.0–7.5. For small volumes, a calcite neutralising filter is a low-maintenance alternative.",
        priority: urgent ? "immediate" : "recommended",
        targets: ["Low pH"],
        effect:
          "Raises pH into 6.5–8.5 and reduces pipe corrosion and metal leaching.",
      });
    } else {
      treatments.push({
        id: "ph-down",
        title: "Reduce alkalinity with acid dosing",
        detail:
          "Meter food-grade citric or phosphoric acid, or inject CO₂ upstream of a contact tank, targeting pH 7.0–7.8. Verify the buffer capacity so the pH does not swing back.",
        priority: urgent ? "immediate" : "recommended",
        targets: ["High pH"],
        effect:
          "Brings pH into range and restores disinfection efficiency; also limits scale formation.",
      });
    }
  }

  if (turbidity && turbidity.status === "caution") {
    treatments.push({
      id: "filtration",
      title: "Multimedia and cartridge filtration",
      detail:
        "Run a 20 µm sediment filter followed by a 1 µm cartridge (use a multimedia sand bed for higher flow). Backwash or replace cartridges on differential pressure.",
      priority: "recommended",
      targets: ["Turbidity"],
      effect:
        "Pulls turbidity below 1 NTU, which is the prerequisite for reliable UV or chlorine disinfection.",
    });
  }

  if (turbidity && turbidity.status === "unsafe") {
    treatments.push({
      id: "coagulation",
      title: "Coagulation–flocculation + sand filtration",
      detail:
        "Dose alum or polyaluminium chloride, flocculate in a settling tank, then run rapid sand filtration with a 1 µm polish. This is the standard train for source water above 5 NTU.",
      priority: "immediate",
      targets: ["High turbidity"],
      effect:
        "Removes the particle load that shelters pathogens; without it, disinfection is unreliable.",
    });
  }

  if (tds && tds.status === "unsafe") {
    treatments.push({
      id: "ro-required",
      title: "Reverse osmosis with pre-treatment",
      detail:
        "Above 2,000 mg/L, RO is required. Add sediment and carbon pre-filters plus a softener or antiscalant to protect the membrane. Blend permeate with low-TDS water if the taste is too flat.",
      priority: "immediate",
      targets: ["High TDS"],
      effect:
        "Removes most dissolved salts and brings TDS toward the 500 mg/L desirable limit.",
    });
  } else if (tds && tds.status === "caution") {
    treatments.push({
      id: "ro-optional",
      title: "Point-of-use RO if taste matters",
      detail:
        "At 500–2,000 mg/L RO is not always mandatory, but a point-of-use RO unit removes most dissolved salts. Blend permeate to keep TDS around 150–300 mg/L.",
      priority: "recommended",
      targets: ["TDS"],
      effect:
        "Improves taste and reduces mineral load without over-demineralising the water.",
    });
  }

  if (temperature && temperature.status === "advisory") {
    treatments.push({
      id: "temperature",
      title: "Stabilise storage temperature",
      detail:
        "Use a covered, shaded tank or an underground sump, and avoid long residence times. Keep the tank below 30 °C to limit biofilm growth.",
      priority: "routine",
      targets: ["Temperature"],
      effect:
        "Slows microbial regrowth and keeps taste stable. Temperature alone is not a health hazard.",
    });
  }

  const needsDisinfection =
    assessment.level === "unsafe" || assessment.level === "caution";

  if (needsDisinfection) {
    treatments.push({
      id: "disinfection",
      title: "Disinfect after clarification",
      detail:
        "Once turbidity is under 1 NTU, apply UV (≥40 mJ/cm²) or chlorinate to 0.2–0.5 mg/L free residual at the tap. Confirm with an E. coli / coliform test.",
      priority: assessment.level === "unsafe" ? "immediate" : "recommended",
      targets: ["Microbiological risk"],
      effect:
        "Adds the pathogen barrier that the sensor kit cannot measure. Always filter first — particles hide microbes from UV and chlorine.",
    });
  }

  treatments.push({
    id: "lab-check",
    title: "Confirm with laboratory testing",
    detail:
      "Run a microbiological panel (E. coli, coliforms) and a heavy-metals screen (arsenic, lead, fluoride, nitrate) before declaring the source potable. Repeat quarterly.",
    priority: assessment.level === "safe" ? "routine" : "recommended",
    targets: ["Unmeasured risks"],
    effect:
      "Closes the gap between physicochemical sensors and true drinking-water safety.",
  });

  treatments.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const monitoring: string[] = [
    "Keep sampling at least every 30 s so spikes are not missed.",
    "Re-check turbidity after every rain event — it is the fastest-moving parameter.",
    "Log filter differential pressure and backwash dates alongside sensor data.",
  ];

  const summary =
    assessment.level === "safe"
      ? "Readings are within limits — no corrective treatment is needed. Maintain routine disinfection and quarterly lab checks."
      : assessment.level === "unknown"
        ? "No readings yet. Treatment guidance will appear as soon as the kit reports."
        : `Start with: ${treatments
            .slice(0, 2)
            .map((t) => t.title.toLowerCase())
            .join(" and ")}.`;

  return { summary, treatments, monitoring };
}
