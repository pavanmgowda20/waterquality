# AquaSentinel

Live water-quality dashboard for two IoT sensor kits, with an explainable
safe/caution/unsafe classification, a treatment playbook, and a chatbot that
explains every verdict.

- **Dashboard** — pH, turbidity, TDS and temperature from both sources, with
  sparklines, live updates over Supabase Realtime, and a quality score per
  source.
- **Classification** — per-parameter checks against BIS 10500:2012
  desirable/permissible limits (WHO GDWQ as a secondary reference).
- **Treatment plan** — prioritized, parameter-linked recommendations
  (filtration, RO, pH correction, disinfection…).
- **Assistant** — a chat panel grounded in the current readings. Works with any
  OpenAI-compatible model, and falls back to a local rules engine when no API
  key is set.

> The demo runs in your browser with simulated readings until you add Supabase
> credentials. Real hardware posts to `POST /api/ingest`.

---

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With no env vars the app starts in **demo mode**:
two simulated sources (one healthy, one drifting into unsafe territory) update
every 5 seconds so you can review the UI, classifier, treatment plan and chat.

---

## Connect Supabase (live data)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the whole of [`supabase/schema.sql`](supabase/schema.sql).
   It creates `sources`, `readings`, indexes, RLS read policies, the realtime
   publication, and a `latest_readings` view.
3. Copy `.env.example` to `.env.local` and fill in:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   SUPABASE_SERVICE_ROLE_KEY=eyJ...        # server only — never expose
   INGEST_TOKEN=<a long random string>
   ```

   The service-role key is under **Project Settings → API**. Keep it out of
   client code and out of git (`.env.local` is already ignored).

4. Restart `npm run dev`. The header should switch from **Demo data** to
   **Live**. If it shows **No readings**, seed a batch:

   ```bash
   npm run seed
   ```

5. Send a test reading:

   ```bash
   curl -X POST http://localhost:3000/api/ingest \
     -H "Content-Type: application/json" \
     -H "x-device-token: $INGEST_TOKEN" \
     -d '{"source_id":"source-a","source_name":"River Intake",
          "ph":7.2,"turbidity":0.8,"tds":310,"temperature":24.5}'
   ```

   The card updates instantly through Realtime. `npm run seed` is optional and
   only appends rows.

---

## Device payload contract

`POST /api/ingest`

| Header | Value |
| --- | --- |
| `Content-Type` | `application/json` |
| `x-device-token` | your `INGEST_TOKEN` |

Body:

```json
{
  "source_id": "source-a",
  "source_name": "River Intake",
  "location": "Upstream · Site A",
  "ph": 7.21,
  "turbidity": 0.84,
  "tds": 312,
  "temperature": 24.6,
  "measured_at": "2026-01-01T10:00:00Z"
}
```

- `source_id` is required and must be stable per kit (`a-z 0-9 . _ -`, max 64).
- `source_name` / `location` are optional; when present the source row is
  created or updated.
- At least one of `ph`, `turbidity`, `tds`, `temperature` is required.
- `measured_at` is optional; the server time is used when omitted.
- Values are range-checked (pH 0–14, turbidity 0–4000 NTU, TDS 0–50000 mg/L,
  temperature −10–80 °C). Bad payloads return `400`/`422`.

A `GET /api/ingest` returns the same contract as JSON for quick debugging.

### ESP32 sketch

```cpp
#include <WiFi.h>
#include <HTTPClient.h>

const char* ENDPOINT = "https://YOUR-APP.vercel.app/api/ingest";
const char* TOKEN    = "YOUR_INGEST_TOKEN";

void sendReading(float ph, float turbidity, float tds, float temperature) {
  if (WiFi.status() != WL_CONNECTED) return;

  String body = String("{\"source_id\":\"source-a\",")
    + "\"source_name\":\"River Intake\",\"location\":\"Site A\","
    + "\"ph\":" + String(ph, 2)
    + ",\"turbidity\":" + String(turbidity, 2)
    + ",\"tds\":" + String(tds, 0)
    + ",\"temperature\":" + String(temperature, 1) + "}";

  HTTPClient http;
  http.begin(ENDPOINT);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-token", TOKEN);

  int code = http.POST(body);
  Serial.printf("POST %d %s\n", code, http.getString().c_str());
  http.end();
}

void setup() {
  Serial.begin(115200);
  WiFi.begin("SSID", "PASSWORD");
  while (WiFi.status() != WL_CONNECTED) delay(500);
}

void loop() {
  sendReading(readPh(), readTurbidity(), readTds(), readTemperature());
  delay(30 * 1000);   // one sample every 30 s for 1–2 months
}
```

Sensor notes:

- **pH** — 2-point calibration (pH 4.0 and 7.0 buffers) before deployment;
  re-calibrate weekly. Store the probe wet.
- **Turbidity** — calibrate voltage → NTU with formazin or a known standard;
  keep the lens clean, and expect drift from biofouling over a long run.
- **TDS** — use temperature-compensated conductivity and the standard
  `TDS ≈ k × EC` conversion; log the compensation temperature.
- Add a watchdog + local SD buffer so a Wi-Fi outage does not lose samples.

---

## How the classification works

Each reading is checked against a desirable range and a permissible range:

| Parameter | Desirable (BIS) | Permissible | Notes |
| --- | --- | --- | --- |
| pH | 6.5 – 8.5 | 6.0 – 9.2 (operational) | BIS allows no relaxation for pH; the outer band is our caution threshold, not a legal limit |
| Turbidity | ≤ 1 NTU | ≤ 5 NTU | Above 1 NTU, disinfection efficiency drops |
| TDS | ≤ 500 mg/L | ≤ 2,000 mg/L | Taste / salinity indicator |
| Temperature | 10 – 30 °C | 5 – 35 °C | Advisory only — never makes water unsafe on its own |

- **safe** — every measured parameter is inside its desirable range.
- **caution** — something is outside desirable but inside permissible.
- **unsafe** — something is outside permissible.

The 0–100 **sensor score** is a weighted distance from the limits, not a
regulatory index. All thresholds live in
[`src/lib/water/standards.ts`](src/lib/water/standards.ts) so you can tune them
per region.

**Important:** these kits measure physicochemical parameters only. They cannot
detect *E. coli*, viruses, arsenic, lead, nitrate or pesticides. The UI says so
in every assessment and the chatbot is instructed never to promise potability.

### Replacing the rules with your trained model

The 1–2 month dataset is the training set. The clean seam is
`assessReading()` in [`src/lib/water/assess.ts`](src/lib/water/assess.ts) — keep
its `Assessment` output shape and swap the internals:

1. **Label** samples using lab results (potable / not potable) or the
   rule-based label as weak supervision, then review a subset manually.
2. **Export** with `select * from readings order by measured_at` (CSV from the
   Supabase table editor).
3. **Train** a gradient-boosted classifier (XGBoost / LightGBM) or a small
   neural net on the four channels plus rolling means/std and time-of-day.
   Handle class imbalance and validate on a held-out *time* window, not a random
   split.
4. **Serve** it from a Python service or an edge function (`/api/predict`) and
   have `assessReading` call it (or precompute predictions on ingest and store
   them on the reading row).
5. **Calibrate** the probability output and keep the per-parameter reasons —
   they are what makes the chatbot trustworthy.

---

## The chatbot

`POST /api/chat` receives the recent conversation plus a snapshot of both
sources and builds a grounded system prompt from the live readings, the
assessment and the treatment playbook.

- With `OPENAI_API_KEY` set, it calls any OpenAI-compatible
  `/chat/completions` endpoint (`OPENAI_BASE_URL`, `OPENAI_MODEL`). Groq,
  Together, OpenRouter, Ollama and LM Studio all work.
- Without a key it answers locally with the rules engine in
  [`src/lib/water/assistant.ts`](src/lib/water/assistant.ts): explains why a
  source was flagged, breaks down a parameter, compares sources, or expands the
  treatment plan.
- If the model call fails, it silently falls back to the local engine, so the
  panel never goes dead.

The prompt forbids inventing readings or regulations and requires the
"physicochemical only" caveat whenever safety is discussed.

---

## Project structure

```
src/
  app/
    api/chat/route.ts      # grounded chat endpoint (LLM + rules fallback)
    api/ingest/route.ts    # device ingestion, token auth, validation
    layout.tsx  page.tsx  globals.css
  components/
    Dashboard.tsx          # layout, alerts, empty/error states
    SourceCard.tsx         # per-source metrics + sparklines
    Recommendations.tsx    # treatment playbook
    ChatPanel.tsx          # assistant UI
  lib/
    demo.ts                # browser simulator for demo mode
    useReadings.ts         # Supabase fetch + realtime + polling fallback
    water/
      standards.ts         # limits and parameter metadata
      assess.ts            # classification + reasons + score
      treatment.ts         # rule-based treatment playbook
      assistant.ts         # prompt building + local answer engine
      view.ts              # view models / chat payload
supabase/schema.sql
scripts/seed.mjs
```

---

## Security notes

- The dashboard only needs the **anon key** and only reads; RLS allows select
  on `sources` and `readings`.
- Writes go through `/api/ingest` with the **service-role key** and a shared
  `INGEST_TOKEN`. The token is compared server-side; rotate it if a kit is lost.
- The API routes are unauthenticated beyond the token and have no rate limiting.
  Before a public launch, add rate limiting (Upstash Redis or a Postgres
  counter), per-device tokens, and a retention policy for old readings.
- `NEXT_PUBLIC_*` variables are public by definition. Never put the service-role
  key in one.

---

## Deploy

1. Push to GitHub and import the repo into Vercel.
2. Add the five environment variables from `.env.example`.
3. Deploy, then point the ESP32 `ENDPOINT` at
   `https://<project>.vercel.app/api/ingest`.
4. Optionally schedule a nightly job to aggregate old readings and keep the
   realtime table small.

## Roadmap

- Lab-result capture per source, so the classifier can be trained on true labels.
- Per-device tokens + alerting (email/Telegram) when a source goes unsafe.
- Rolling-window features (1 h / 24 h mean, slope) in the UI and model.
- Multi-tenant sites and role-based access.
- Data export button and a labelled training-set view.
