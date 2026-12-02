import type { ParameterKey, SourceSnapshot } from "@/lib/types";
import type { Assessment } from "./assess";

export interface DashboardSnapshot extends SourceSnapshot {
  assessment: Assessment;
}

export interface ChatPayloadSnapshot {
  source: { id: string; name: string; location?: string | null };
  latest: {
    ph: number | null;
    turbidity: number | null;
    tds: number | null;
    temperature: number | null;
    measured_at: string;
  };
  trend: Partial<Record<ParameterKey, number[]>>;
}

export function toChatPayload(snapshots: DashboardSnapshot[]): ChatPayloadSnapshot[] {
  return snapshots.map((snapshot) => {
    const trend: Partial<Record<ParameterKey, number[]>> = {};
    for (const key of ["ph", "turbidity", "tds", "temperature"] as ParameterKey[]) {
      trend[key] = snapshot.history
        .slice(-10)
        .map((reading) => reading[key])
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    }
    return {
      source: {
        id: snapshot.source.id,
        name: snapshot.source.name,
        location: snapshot.source.location ?? null,
      },
      latest: {
        ph: snapshot.latest.ph,
        turbidity: snapshot.latest.turbidity,
        tds: snapshot.latest.tds,
        temperature: snapshot.latest.temperature,
        measured_at: snapshot.latest.measured_at,
      },
      trend,
    };
  });
}
