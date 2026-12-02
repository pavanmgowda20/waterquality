# AquaSentinel

Live water-quality dashboard for an IoT sensor kit, with an explainable
safe/caution/unsafe classification, a treatment playbook, and a chatbot that
explains every verdict.

- **Dashboard** — pH, turbidity, TDS and temperature from your kit, with live
  updates over Firebase Realtime Database and a quality score.
- **Classification** — per-parameter checks against BIS 10500:2012
  desirable/permissible limits (WHO GDWQ as a secondary reference).
- **Treatment plan** — prioritized, parameter-linked recommendations
  (filtration, RO, pH correction, disinfection…).
- **Assistant** — a chat panel grounded in the current readings. Works with any
  OpenAI-compatible model, and falls back to a local rules engine when no API
  key is set.

> The dashboard connects to Firebase out of the box. Set
> `NEXT_PUBLIC_DEMO_MODE=true` if you want simulated readings instead.

---

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The app subscribes to the ESP32's Firebase
Realtime Database and renders each new sample as it arrives. Set
`NEXT_PUBLIC_DEMO_MODE=true` to use one simulated source instead.

---

## Live data from Firebase

The ESP32 publishes one JSON object to the Realtime Database at
`waterQuality/latest` in the `esp32-iot-ce372` project. The dashboard listens
with the Firebase JS SDK, so every write appears immediately.

1. In the Firebase console open **Realtime Database → Rules** and keep reads
   open for the dashboard:

   ```json
   {
     "rules": {
       "waterQuality": {
         ".read": true,
         ".write": true,
         "history": {
           ".indexOn": ["measured_at"]
         }
       }
     }
   }
   ```

   Open writes are fine while prototyping — lock them down before publishing.
   The `history` index keeps the dashboard's last-60 query fast as samples
   accumulate.

2. The web config is already set as the default in
   [`src/lib/firebase/client.ts`](src/lib/firebase/client.ts). Override any
   value with `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local` if needed.

3. The expected payload:

   ```json
   {
     "phVoltage": 2.51,
     "turbidity": 0.8,
     "tds": 310,
     "temperature": 24.5,
     "uptimeMs": 123456
   }
   ```

   - `ph` is used when present. While the probe is broken, a missing pH is
     replaced with `NEXT_PUBLIC_FAKE_PH` (default 7.2, inside the desirable
     range); `phVoltage` is ignored.
   - `turbidity` is NTU, `tds` is ppm, `temperature` is °C.
   - `timestamp` (ISO string or epoch) is optional; without it the browser
     receive time is used.

   Every sample the dashboard receives is also appended to
   `waterQuality/history/<key>` and shown in the **Stored readings** table.
   Because the browser does the saving, keep a dashboard tab open to capture
   continuously — or have the ESP32 write each sample to `waterQuality/history`
   as well.

### Legacy Supabase ingest

`/api/ingest` and `npm run seed` still write to Supabase when configured, but
the dashboard no longer reads from Supabase. The payload contract below applies
only to that optional endpoint.

---

## Device payload contract (Supabase ingest only)

`POST /api/ingest`

| Header | Value |
| --- | --- |
| `Content-Type` | `application/json` |
| `x-device-token` | your `INGEST_TOKEN` |

Body:

```json
{
  "source_id": "source-a",
  "source_name": "Your water",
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
- Values are range-checked (pH 0–14, turbidity 0–4000 NTU, TDS 0–50000 ppm,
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
    + "\"source_name\":\"Your water\","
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
| TDS | ≤ 500 ppm | ≤ 2,000 ppm | Taste / salinity indicator |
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
2. **Export** the readings from whichever database you use (CSV or JSON dump).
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

`POST /api/chat` receives the recent conversation plus a snapshot of the latest
reading and builds a grounded system prompt from the live readings, the
assessment and the treatment playbook.

- With `OPENAI_API_KEY` set, it calls any OpenAI-compatible
  `/chat/completions` endpoint (`OPENAI_BASE_URL`, `OPENAI_MODEL`). Groq,
  Together, OpenRouter, Ollama and LM Studio all work.
- Without a key it answers locally with the rules engine in
  [`src/lib/water/assistant.ts`](src/lib/water/assistant.ts): explains why the
  water was flagged, breaks down a parameter, or expands the treatment plan.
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
    SourceCard.tsx         # single compact metrics card
    ReadingsTable.tsx      # stored-reading history table
    Recommendations.tsx    # treatment playbook
    ChatPanel.tsx          # assistant UI
  lib/
    demo.ts                # browser simulator for demo mode
    firebase/client.ts     # Firebase app + Realtime Database connection
    useReadings.ts         # Firebase realtime subscription (demo fallback)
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

- The Firebase web config (`apiKey`, `databaseURL`, …) is public by design; it
  identifies the project but does not grant access. Access is controlled by the
  Realtime Database rules.
- The rules quoted above allow public read and write while prototyping. Before
  a public launch, restrict writes to an authenticated device or move ingestion
  behind a token-protected server endpoint, and limit reads to your app.
- `/api/ingest` (legacy Supabase path) uses the service-role key plus
  `INGEST_TOKEN` and has no rate limiting. Rotate the token if a kit is lost.
- `NEXT_PUBLIC_*` variables are public by definition. Never put the
  service-role key in one.

---

## Deploy

1. Push to GitHub and import the repo into Vercel.
2. Add the Firebase environment variables from `.env.example` (the defaults
   already point at `esp32-iot-ce372`).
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
