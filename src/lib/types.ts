export type ParameterKey = "ph" | "turbidity" | "tds" | "temperature";

export interface Source {
  id: string;
  name: string;
  location?: string | null;
  description?: string | null;
}

export interface Reading {
  id?: number | string;
  source_id: string;
  ph: number | null;
  turbidity: number | null;
  tds: number | null;
  temperature: number | null;
  measured_at: string;
}

export interface SourceSnapshot {
  source: Source;
  latest: Reading;
  history: Reading[];
}
