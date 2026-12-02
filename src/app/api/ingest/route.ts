import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FIELDS = ["ph", "turbidity", "tds", "temperature"] as const;
type Field = (typeof FIELDS)[number];

const RANGES: Record<Field, [number, number]> = {
  ph: [0, 14],
  turbidity: [0, 4000],
  tds: [0, 50000],
  temperature: [-10, 80],
};

export async function GET() {
  return NextResponse.json({
    endpoint: "POST /api/ingest",
    headers: {
      "Content-Type": "application/json",
      "x-device-token": "<INGEST_TOKEN from your server env>",
    },
    body: {
      source_id: "source-a",
      source_name: "Your water",
      ph: 7.21,
      turbidity: 0.84,
      tds: 312,
      temperature: 24.6,
      measured_at: "2026-01-01T10:00:00Z",
    },
    notes: [
      "source_id must be a stable slug; use the same one for every reading.",
      "source_name and location are optional; they only label the source row, which the dashboard does not display.",
      "measured_at is optional; the server timestamp is used when omitted.",
      "At least one of ph, turbidity, tds, temperature must be present.",
    ],
  });
}

export async function POST(request: Request) {
  const expected = process.env.INGEST_TOKEN;
  if (!expected) {
    return NextResponse.json(
      { error: "INGEST_TOKEN is not configured on the server." },
      { status: 500 },
    );
  }

  const token = request.headers.get("x-device-token");
  if (!token || token !== expected) {
    return NextResponse.json({ error: "Invalid or missing x-device-token." }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const sourceId = String(body?.source_id ?? "").trim();
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(sourceId)) {
    return NextResponse.json(
      { error: "source_id must be 1–64 characters: letters, numbers, dot, dash or underscore." },
      { status: 400 },
    );
  }

  const values: Record<Field, number | null> = {
    ph: null,
    turbidity: null,
    tds: null,
    temperature: null,
  };

  for (const field of FIELDS) {
    const raw = body?.[field];
    if (raw === undefined || raw === null || raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return NextResponse.json({ error: `${field} must be a number.` }, { status: 400 });
    }
    const [min, max] = RANGES[field];
    if (value < min || value > max) {
      return NextResponse.json(
        { error: `${field} out of plausible range (${min}–${max}).` },
        { status: 422 },
      );
    }
    values[field] = value;
  }

  if (FIELDS.every((field) => values[field] === null)) {
    return NextResponse.json(
      { error: "At least one of ph, turbidity, tds, temperature is required." },
      { status: 422 },
    );
  }

  const measuredAt =
    typeof body?.measured_at === "string" && !Number.isNaN(Date.parse(body.measured_at))
      ? new Date(body.measured_at).toISOString()
      : new Date().toISOString();

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 500 },
    );
  }

  const sourceName =
    typeof body?.source_name === "string" && body.source_name.trim()
      ? body.source_name.trim().slice(0, 120)
      : null;
  const location =
    typeof body?.location === "string" && body.location.trim()
      ? body.location.trim().slice(0, 160)
      : null;

  if (sourceName) {
    const sourceRow: Record<string, unknown> = {
      id: sourceId,
      name: sourceName,
      updated_at: new Date().toISOString(),
    };
    // Never wipe a location the dashboard already knows about.
    if (location) sourceRow.location = location;

    const { error: sourceError } = await supabase
      .from("sources")
      .upsert(sourceRow, { onConflict: "id" });
    if (sourceError) {
      console.error("[ingest] source upsert failed", sourceError);
      return NextResponse.json({ error: "Could not store the source." }, { status: 500 });
    }
  }

  const { error } = await supabase.from("readings").insert({
    source_id: sourceId,
    ...values,
    measured_at: measuredAt,
  });

  if (error) {
    console.error("[ingest] insert failed", error);
    return NextResponse.json({ error: "Could not store the reading." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, source_id: sourceId, measured_at: measuredAt }, { status: 201 });
}
