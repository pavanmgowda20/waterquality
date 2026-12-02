import { StatusPill } from "@/components/StatusPill";
import type { ParameterKey, Reading } from "@/lib/types";
import { assessReading, formatValue } from "@/lib/water/assess";

const ROWS = 20;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function stamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${pad(date.getDate())} ${date.toLocaleString("en-US", { month: "short" })} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function cell(reading: Reading, key: ParameterKey): string {
  return formatValue(key, reading[key]);
}

export function ReadingsTable({ readings }: { readings: Reading[] }) {
  const rows = [...readings].reverse().slice(0, ROWS);

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div>
          <h2 className="text-sm font-semibold">Stored readings</h2>
          <p className="mt-0.5 text-[11px] text-muted">
            Every sample is saved to Firebase · waterQuality/history
          </p>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
          {readings.length} sample{readings.length === 1 ? "" : "s"}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-[12px] text-slate-500">
          No readings stored yet — the first sample will appear here.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] uppercase tracking-[0.12em] text-slate-500">
                <th className="px-5 py-2.5 font-semibold">Time</th>
                <th className="px-3 py-2.5 font-semibold">pH</th>
                <th className="px-3 py-2.5 font-semibold">Turbidity (NTU)</th>
                <th className="px-3 py-2.5 font-semibold">TDS (ppm)</th>
                <th className="px-3 py-2.5 font-semibold">Temp (°C)</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((reading) => (
                <tr
                  key={reading.id ?? reading.measured_at}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                >
                  <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-slate-600">
                    {stamp(reading.measured_at)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums text-slate-800">
                    {cell(reading, "ph")}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums text-slate-800">
                    {cell(reading, "turbidity")}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums text-slate-800">
                    {cell(reading, "tds")}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums text-slate-800">
                    {cell(reading, "temperature")}
                  </td>
                  <td className="px-5 py-2.5">
                    <StatusPill level={assessReading(reading).level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t border-slate-200 px-5 py-2.5">
        <p className="text-[10px] text-slate-500">
          Showing the latest {rows.length} of {readings.length} stored samples, newest
          first.
        </p>
      </div>
    </section>
  );
}
