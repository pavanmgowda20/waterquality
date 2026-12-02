import type { ParameterKey, Reading, Source } from "@/lib/types";
import { MICRO_NOTE, assessReading, type Assessment } from "./assess";
import { PARAMETERS, STANDARDS_NOTE, STANDARDS_SNAPSHOT } from "./standards";
import { recommendTreatments, type Playbook } from "./treatment";

export interface SnapshotInput {
  source: Source;
  latest: Reading;
  trend?: Partial<Record<ParameterKey, number[]>>;
}

export interface PreparedSnapshot extends SnapshotInput {
  assessment: Assessment;
  playbook: Playbook;
}

export function prepareSnapshot(input: SnapshotInput): PreparedSnapshot {
  const assessment = assessReading(input.latest);
  return { ...input, assessment, playbook: recommendTreatments(assessment) };
}

export const SYSTEM_PROMPT = `You are AquaSentinel, the water-quality assistant inside a live IoT monitoring dashboard.

You are given the current readings from two sensor kits, a rule-based assessment, and a treatment playbook. Answer using only that context and general drinking-water knowledge.

Rules:
- Be specific: cite the actual numbers, their limits and the source name.
- Structure answers with a one-line verdict, then 2–4 short bullets. Keep under 170 words unless the user asks for depth.
- When asked "why", explain which parameter crossed which limit and the physical consequence (corrosion, disinfection shielding, scaling, salinity, etc.).
- When asked about treatment, order actions by priority and mention the target parameter.
- Never promise the water is safe to drink. Sensors measure physicochemical parameters only; pathogens and heavy metals need lab tests. Say so when safety is discussed.
- If data is missing or a parameter is null, say so instead of guessing.
- Do not invent readings, regulations or lab results.`;

function trendFor(key: ParameterKey, values?: number[]): string | null {
  if (!values || values.length < 3) return null;
  const head = values.slice(0, Math.max(1, Math.floor(values.length / 3)));
  const tail = values.slice(-Math.max(1, Math.floor(values.length / 3)));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const delta = avg(tail) - avg(head);
  const thresholds: Record<ParameterKey, number> = {
    ph: 0.12,
    turbidity: 0.25,
    tds: 25,
    temperature: 0.4,
  };
  if (delta > thresholds[key]) return "rising";
  if (delta < -thresholds[key]) return "falling";
  return "steady";
}

function trendSentence(snapshot: PreparedSnapshot): string | null {
  const parts: string[] = [];
  for (const key of ["ph", "turbidity", "tds", "temperature"] as ParameterKey[]) {
    const direction = trendFor(key, snapshot.trend?.[key]);
    if (direction && direction !== "steady") {
      parts.push(`${PARAMETERS[key].label} is ${direction}`);
    }
  }
  return parts.length ? `Recent samples show ${parts.join(", ")}.` : null;
}

function paramLine(snapshot: PreparedSnapshot, key: ParameterKey): string {
  const p = snapshot.assessment.params.find((x) => x.key === key)!;
  const unit = p.unit ? ` ${p.unit}` : "";
  const status =
    p.status === "good"
      ? "within range"
      : p.status === "advisory"
        ? "outside comfort range (advisory)"
        : p.status === "unknown"
          ? "no reading"
          : p.status === "caution"
            ? "outside desirable limit"
            : "outside permissible limit";
  return `${p.label} ${p.display}${unit} — ${status} (limit ${p.limitText})`;
}

export function buildPromptContext(snapshots: PreparedSnapshot[]): string {
  const blocks = snapshots.map((s, index) => {
    const a = s.assessment;
    const treatments = s.playbook.treatments
      .map((t) => `  - ${t.title} [${t.priority}] targets ${t.targets.join(", ")}: ${t.effect}`)
      .join("\n");
    const trend = trendSentence(s) ?? "No trend available yet.";
    const params = a.params
      .map((p) => {
        const unit = p.unit ? ` ${p.unit}` : "";
        return `  - ${p.label}: ${p.display}${unit} (limit ${p.limitText}) — ${p.status}`;
      })
      .join("\n");
    return `SOURCE ${index + 1}: ${s.source.name}${s.source.location ? ` — ${s.source.location}` : ""} (id: ${s.source.id})
Measured at: ${s.latest.measured_at}
Parameters:
${params}
Overall: ${a.level} · sensor score ${a.score}/100
Reasons:
${a.reasons.length ? a.reasons.map((r) => `  - ${r}`).join("\n") : "  - All monitored parameters within desirable limits."}
Trend: ${trend}
Treatment playbook:
${treatments}`;
  });

  return `LIVE SENSOR CONTEXT
${blocks.join("\n\n")}

STANDARDS
${STANDARDS_NOTE}
${STANDARDS_SNAPSHOT}

The dashboard has already computed the assessments above. Do not recompute or contradict them; explain them.`;
}

const DISCLAIMER = `_${MICRO_NOTE}_`;

function formatSourceHeading(snapshot: PreparedSnapshot): string {
  const a = snapshot.assessment;
  return `**${snapshot.source.name}** — ${a.headline} · sensor score ${a.score}/100`;
}

function explain(snapshot: PreparedSnapshot): string {
  const a = snapshot.assessment;
  const lines: string[] = [formatSourceHeading(snapshot)];

  if (a.level === "unknown") {
    return `${lines[0]}\n\nNo readings have arrived yet, so there is nothing to assess. Check the device's network connection and the \`/api/ingest\` logs.`;
  }

  if (a.reasons.length) {
    lines.push("", "What pushed it out of range:");
    for (const reason of a.reasons) lines.push(`- ${reason}`);
  } else {
    lines.push(
      "",
      `All four monitored parameters are inside their desirable range: ${paramLine(snapshot, "ph")}, ${paramLine(snapshot, "turbidity")}, ${paramLine(snapshot, "tds")}, ${paramLine(snapshot, "temperature")}.`,
    );
  }

  for (const advisory of a.advisories) lines.push(`- Advisory: ${advisory}`);

  const trend = trendSentence(snapshot);
  if (trend) lines.push("", trend);
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

function treatmentAnswer(snapshot: PreparedSnapshot): string {
  const playbook = snapshot.playbook;
  const lines: string[] = [formatSourceHeading(snapshot), "", playbook.summary, ""];
  const items = playbook.treatments.filter((t) => t.priority !== "routine").slice(0, 4);
  const chosen = items.length ? items : playbook.treatments.slice(0, 2);

  chosen.forEach((t, i) => {
    lines.push(`${i + 1}. **${t.title}** _(${t.priority})_`);
    lines.push(`   ${t.detail}`);
    lines.push(`   Why: ${t.effect}`);
  });

  if (snapshot.assessment.level === "safe") {
    lines.push(
      "",
      "Since the readings pass, keep the barriers you already have (filtration + disinfection) and re-test after heavy rain or any change at the source.",
    );
  }

  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

function compareAnswer(snapshots: PreparedSnapshot[]): string {
  const lines = ["**Side-by-side**", ""];
  for (const s of snapshots) {
    lines.push(
      `${formatSourceHeading(s)} — pH ${s.assessment.params[0].display}, turbidity ${s.assessment.params[1].display} NTU, TDS ${s.assessment.params[2].display} mg/L.`,
    );
  }
  const ranked = [...snapshots].sort((a, b) => b.assessment.score - a.assessment.score);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  lines.push("");
  if (best && worst && best !== worst) {
    lines.push(
      `Bottom line: **${best.source.name}** is the stronger source right now (score ${best.assessment.score} vs ${worst.assessment.score}). ${worst.assessment.level === "safe" ? "Both are within limits, so preference can be based on cost and yield." : `${worst.source.name} needs the treatment steps shown in its playbook before it can be used for drinking.`}`,
    );
  }
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

function parameterAnswer(snapshot: PreparedSnapshot, key: ParameterKey): string {
  const meta = PARAMETERS[key];
  const p = snapshot.assessment.params.find((x) => x.key === key)!;
  const unit = p.unit ? ` ${p.unit}` : "";
  const lines = [
    `**${meta.label}**${unit ? ` (${meta.unit})` : ""} — ${snapshot.source.name}`,
    "",
    `Current reading: **${p.display}${unit}**. Guideline: ${meta.limitText}.`,
    "",
    meta.description,
  ];

  if (p.status === "good") {
    lines.push("", "This reading is within the desirable range, so no action is needed for this parameter.");
  } else if (p.note) {
    lines.push("", p.note);
    const treatment = snapshot.playbook.treatments.find((t) =>
      t.targets.some((target) => target.toLowerCase().includes(meta.label.toLowerCase())),
    );
    if (treatment) {
      lines.push("", `Suggested action: **${treatment.title}** — ${treatment.detail}`);
    }
  }

  if (meta.advisory) {
    lines.push("", "Temperature is advisory only — it does not make water unsafe by itself.");
  }

  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

function overview(snapshots: PreparedSnapshot[]): string {
  const lines = ["**Current status**", ""];
  for (const s of snapshots) {
    const a = s.assessment;
    const worst = a.params.find((p) => p.status === "unsafe") ?? a.params.find((p) => p.status === "caution");
    lines.push(
      `- ${formatSourceHeading(s)}${worst ? ` — driven by ${worst.label} at ${worst.display}${worst.unit ? " " + worst.unit : ""}` : ""}`,
    );
  }
  lines.push(
    "",
    "I can explain why a source was flagged, walk through any parameter (pH, turbidity, TDS, temperature), compare the two sources, or lay out a treatment plan.",
    "",
    DISCLAIMER,
  );
  return lines.join("\n");
}

function selectSnapshots(question: string, snapshots: PreparedSnapshot[]): PreparedSnapshot[] {
  const text = question.toLowerCase();
  if (/\b(compare|both|versus|vs)\b/.test(text)) return snapshots;

  const hits = snapshots.filter((s, index) => {
    const letter = String.fromCharCode(97 + index);
    return (
      text.includes(s.source.name.toLowerCase()) ||
      text.includes(s.source.id.toLowerCase()) ||
      new RegExp(`\\bsource\\s*${letter}\\b`).test(text) ||
      new RegExp(`\\bsite\\s*${letter}\\b`).test(text)
    );
  });

  if (hits.length) return hits;
  const urgent = snapshots.filter((s) => s.assessment.level === "unsafe");
  return urgent.length ? urgent : snapshots;
}

export function answerLocally(question: string, snapshots: PreparedSnapshot[]): string {
  if (!snapshots.length) {
    return "I don't have any sensor snapshots yet. Once the kits start posting to `/api/ingest`, I can explain the readings and recommend treatment.";
  }

  const q = question.toLowerCase().trim();
  const selected = selectSnapshots(q, snapshots);
  const primary = selected[0];

  if (/^(hi|hello|hey|namaste|good (morning|evening))\b/.test(q)) {
    return `Hello — I'm monitoring ${snapshots.map((s) => s.source.name).join(" and ")}.

Right now: ${snapshots.map((s) => `${s.source.name} is **${s.assessment.headline.toLowerCase()}** (${s.assessment.score}/100)`).join("; ")}.

Ask me why a source was flagged, what a parameter means, or how to treat the water.`;
  }

  if (/\b(help|what can you|capabilit)/.test(q)) {
    return `I can:
- Explain why a source was classified safe, caution or unsafe.
- Break down pH, turbidity, TDS and temperature against their limits.
- Recommend treatment steps, ordered by priority.
- Compare the two sources and suggest which to prefer.

Try: "Why is Source B flagged?" or "How do I fix high turbidity?"`;
  }

  if (/\b(treat|fix|remed|solution|reduce|lower|improve|remove|filter|ro\b|reverse osmosis|chlorin|uv\b|boil|what should (i|we) do)\b/.test(q)) {
    return treatmentAnswer(primary);
  }

  if (/\b(compare|both|versus|vs)\b/.test(q)) {
    return compareAnswer(selected.length > 1 ? selected : snapshots);
  }

  if (/\b(why|explain|reason|flagged|unsafe|cautio|problem|wrong|matter)\b/.test(q)) {
    return explain(primary);
  }

  const paramMatch = q.match(/\b(ph|tds|turbidity|temperature|temp)\b/);
  if (paramMatch) {
    const key: ParameterKey =
      paramMatch[1] === "temp" ? "temperature" : (paramMatch[1] as ParameterKey);
    const target = selected.length === 1 ? selected[0] : snapshots[0];
    return parameterAnswer(target, key);
  }

  return overview(selected);
}
