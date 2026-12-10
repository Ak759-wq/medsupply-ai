# MedSupply AI: catch essential-medicine stockouts before they happen

**PromptWars × TCU (Hack2skill × Google for Developers).** Problem statement: _The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen._

MedSupply AI is a medicine supply intelligence platform for a district public-health system. It forecasts demand for every medicine at every facility and predicts the day each one runs out. It also finds stock that will expire unused, matches surplus to shortage within transport and cold-chain limits, plans purchases, and explains each decision. Transfers go through an approve/reject workflow with an audit log.

> All data is **simulated**. The app runs fully **without any API keys**: a deterministic engine powers every screen. Gemini adds a natural-language decision brief and the "Ask MedSupply" assistant on the server, grounded only on what the engine computed.

---

## 1. Chosen vertical and persona

**Vertical:** public-health supply chain (last-mile essential medicines).

**Personas (switchable in the header):**

| Persona                                    | Sees                                                                                       | Can do                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **District supply officer** (DHO / DPM)    | All 6 facilities in Tumakuru district: network KPIs, every transfer and order              | Approve or reject transfers (rejecting requires a reason), export the procurement CSV, run what-ifs |
| **Facility pharmacist** (PHC/CHC/DH store) | Only their facility: its risks, its expiring batches, transfers in or out, its order lines | Flag a transfer as urgent and download transfer notes. **Cannot approve**                           |

The persona changes the computed view (`scopeToPersona`), the KPIs, the controls offered, and the context given to the AI layer. A pharmacist's assistant answers only about their own facility.

## 2. How it works

```mermaid
flowchart LR
  subgraph Data["Simulated data (seeded, deterministic)"]
    F[6 facilities<br/>lat/lng, cold chain]
    M[14 NLEM medicines<br/>VEN, lead time, cost, pack]
    C[90 days daily consumption<br/>trend + weekday + noise]
    B[Batches with expiry]
    P[Pending supplier orders]
  end
  CSV[CSV import<br/>zod-validated] --> B
  Data --> E1
  subgraph Engine["Deterministic engine (pure TS, unit-tested)"]
    E1[Forecast<br/>Holt damped trend × weekday index<br/>95% prediction interval] --> E2[FEFO day-by-day simulation<br/>stockout day · expiry waste]
    E2 --> E3[Risk + safety stock + ROP]
    E3 --> E4[Redistribution optimiser<br/>greedy, constraint-checked]
    E4 --> E5[Procurement plan<br/>order-up-to, net of transfers]
    E4 --> E6[Expiry actions]
    E5 --> E7[Explanations: why / affected / action / impact]
  end
  S[What-if scenario<br/>surge %, supplier delay, limits] --> Engine
  Engine --> UI[Next.js UI<br/>dashboard, tables, SVG charts, map]
  Engine --> CTX[Grounding context<br/>id-tagged facts only]
  CTX --> G{{Gemini API<br/>structured JSON output}}
  G -->|zod-validated, citations checked| UI
  CTX -->|no key / failure| FB[Deterministic brief + rule-based assistant] --> UI
  UI --> WF[Approve / reject workflow<br/>audit log]
  WF -->|rejected ids| E5
```

### Approach and logic (formulas)

| Step                      | Logic                                                                                                                                                                                                                                                                                                                                                                                                       | Code                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **Demand forecast**       | Weekday seasonal indices `s_w = mean(y on weekday w) / mean(y)`, shrunk towards 1 when history is short. Holt's **damped-trend** smoothing on `x_t = y_t / s_w`: `ℓ_t = αx_t + (1−α)(ℓ_{t−1} + φb_{t−1})`, `b_t = β(ℓ_t − ℓ_{t−1}) + (1−β)φb_{t−1}`. Forecast `ŷ_{t+h} = (ℓ_t + Σφ^i·b_t)·s_w·surge`. 95% PI = `ŷ ± 1.96·σ·√(1+(h−1)α²)`, where σ is the std-dev of one-step errors. α=0.3, β=0.08, φ=0.97. | `lib/engine/forecast.ts`             |
| **Stockout prediction**   | Day-by-day **FEFO** simulation over the horizon. Each day pending deliveries arrive (shifted by any supplier delay), demand is issued earliest-expiry first, and lots past expiry become waste. The **stockout day** is the first day demand cannot be met. Days of cover use shelf stock only.                                                                                                             | `lib/engine/inventory.ts`, `item.ts` |
| **Risk level**            | `critical`: out within 7 days, or a **Vital** medicine out before a new order could arrive. `high`: out before lead time. `medium`: out before lead time + review period. Otherwise `low`.                                                                                                                                                                                                                  | `classifyRisk`                       |
| **Safety stock / ROP**    | `SS = z(SL)·σ_daily·√L`, `ROP = μ·L + SS`. SL is 95% by default, and **Vital (VEN = V) items never go below 99%**.                                                                                                                                                                                                                                                                                          | `safetyStock`, `reorderPoint`        |
| **Expiry intelligence**   | The same FEFO simulation with a 180-day look-ahead gives the **units of each batch that expire before they are used**. Action per batch: dispose (expired, BMW Rules 2016), transfer (if a proposal moves it), return/swap with the district warehouse (≥30 days left), use first (FEFO, outreach), or monitor.                                                                                             | `lib/engine/expiry.ts`               |
| **Redistribution**        | Need = `demand(L + R) + SS − (on-hand − own expiry risk) − pending`. Donor can give `max(0, on-hand − expiry risk − own need)` **plus every unit it would waste anyway**. Needs are served most urgent first (risk, then earliest stockout). Donors are ranked by rescuable waste, then transit time. Constraints are listed below.                                                                         | `lib/engine/redistribution.ts`       |
| **Procurement**           | Periodic review, order-up-to: `target = Σforecast(L + R) + SS`. `position = on-hand − expiry risk + pending + transfers in − (transfers out − rescued units)`. `order = ⌈(target − position)/pack⌉·pack`. **Emergency indent** if the item still stocks out before lead time after transfers. **Order now** if position ≤ ROP. Rejected transfers are excluded and the plan re-computes.                    | `lib/engine/procurement.ts`          |
| **Decision intelligence** | For each at-risk item: why (cover vs lead time, demand trend, pending supply, blocking constraint), affected facilities, the single best action, and its impact (stockout day before → after).                                                                                                                                                                                                              | `lib/engine/explain.ts`              |

**Transfer constraints enforced:**

- The donor keeps its own lead-time-plus-review demand plus safety stock. This is re-verified by re-simulating the donor after the transfer.
- Road transit time must be within the maximum (default 4 h). Distance = haversine × 1.35 road factor, at 35 km/h plus 0.5 h handling.
- Cold-chain medicines (insulin, oxytocin, rabies vaccine) move only between facilities with a working cold chain, and only within the vaccine-carrier hold time (default 3 h).
- Every shipped lot must be usable at the receiver before expiry: `shelf life − transit ≥ qty / receiver daily use + 3-day margin`, with at least 7 days of shelf life on arrival.
- Low-value trips (< ₹1,000) are skipped unless the medicine is Vital, the receiver is critical, or the transfer rescues expiring stock.
- Every proposal is re-simulated and shows the receiver's stockout day before and after.

### The problem-statement example, verified

The A/B/C example is a selectable dataset (Data → "Problem-statement example") and has its own unit tests (`tests/example.test.ts`):

| Medicine | A   | B   | C   |
| -------- | --- | --- | --- |
| X        | 5   | 100 | 20  |
| Y        | 80  | 10  | 15  |
| Z        | 20  | 15  | 120 |

At constant use (X: A 1.25/day, B 2/day), **Facility A runs out of X on day 4 (critical)**. 60 of B's 100 units expire in 20 days and B uses only 42 of them, so **18 units would be wasted**. The engine proposes **TR-X-B-A**: rescued short-dated units plus spare long-dated stock. It checks B keeps its own 28-day need, checks shelf life against A's consumption, and moves A's stockout from day 4 to day 28. The proposal waits for approval by the district officer. The same logic proposes A → B for Y and C → A/B for Z.

## 3. Features (mapped to the brief)

1. **Predictive stockout intelligence.** `/stockouts` has a sortable, filterable risk table: cover, stockout date, trend, lead time. Each item opens an accessible SVG forecast chart with history, forecast, 95% band, stockout marker, and a data-table alternative.
2. **Medicine expiry intelligence.** `/expiry` lists batches that will expire unused, their ₹ value at risk, expired stock still on shelves, and the recommended action for each.
3. **Smart resource redistribution.** `/transfers` shows transfer proposals with their batches, route, constraint checks and impact. It also lists blocked transfers with the reason. The officer approves, or rejects with a mandatory reason in an accessible modal. Each proposal has a downloadable transfer note. All actions go to an **audit log** (persisted in `localStorage`, clearly labelled as simulated).
4. **Intelligent procurement planning.** `/procurement` shows the order-up-to plan net of transfers, with urgency (emergency indent / order now / planned) and **CSV export** (formula-injection safe).
5. **AI decision intelligence.** "Decision brief" (overview and per item) and the **Ask MedSupply** chat. Both answer why a shortage may occur, which facilities are affected, and which action reduces risk.
6. **What-if simulator.** `/simulator` has demand surges by medicine or facility (outbreak presets), supplier delay, transit and cold-box limits, service level, review period and horizon. It compares baseline vs scenario and lists items that get worse. The scenario applies everywhere until reset.
7. **Facility map.** `/facilities` has a schematic SVG map with transfer arrows and cold-chain status, plus a list alternative.
8. **CSV import.** `/data` accepts your own stock file, validated server-side by zod with per-line errors. It also switches between the Tumakuru and A/B/C datasets.

## 4. Google services used

| Service                    | How                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gemini API** (Google AI) | `POST /v1beta/models/{model}:generateContent` from the server only. The key goes in the `x-goog-api-key` header, never in the URL or the client. Requests use **structured output** (`responseMimeType: application/json` + `responseSchema`) and are zod-validated. Each call has a 12 s timeout and a 10-minute result cache. The model is `GEMINI_MODEL` (default `gemini-2.5-flash-lite`), with **automatic fallback to `gemini-flash-latest` on HTTP 404**. |
| **Google Cloud Run**       | Production target. The `Dockerfile` builds a small standalone Node 22 Alpine image that runs as a non-root user and listens on `$PORT` (8080), with a `/api/health` probe.                                                                                                                                                                                                                                                                                       |
| **Google Cloud Build**     | `cloudbuild.yaml` builds, pushes to Artifact Registry and deploys. `gcloud run deploy --source .` also uses Cloud Build behind the scenes, with `.gcloudignore` keeping uploads small.                                                                                                                                                                                                                                                                           |
| **Google Fonts**           | Anton, Inter (with optical-size axis), Just Me Again Down Here and DM Mono, all self-hosted at build time via `next/font/google`, so there are no runtime font requests and the CSP stays `font-src 'self'`.                                                                                                                                                                                                                                                     |
| **Secret Manager** (opt.)  | Recommended for `GEMINI_API_KEY` on Cloud Run (`--set-secrets`).                                                                                                                                                                                                                                                                                                                                                                                                 |

### AI safety and grounding

- The model only sees a compact **grounding context** built from the engine's output (`lib/ai/context.ts`). Every fact carries an id (`R:PHC-KRA:OXY`, `TR-…`, `P:…`, `E:…`).
- The model must cite fact ids. **Citations are checked**: brief actions citing unknown ids are dropped. If nothing real is cited, the engine's own brief or answer is shown instead.
- User text is sanitised (control characters, markup delimiters, whitespace, 500-character cap). Prompt-injection patterns are **refused before any model call**. The question is wrapped in `<user_question>` and the system prompt declares it untrusted.
- AI routes are **rate-limited** per client (default 12/min, `AI_RATE_LIMIT_PER_MIN`) with `Retry-After`, and have body-size caps.
- The server **recomputes** the analysis from validated inputs (dataset id, scenario, rejected ids, optional imported stock). It never trusts client-computed numbers.

## 5. Run it

### Local (no keys needed)

```bash
npm ci
npm run dev            # http://localhost:3000
# optional AI layer:
cp .env.example .env.local   # then set GEMINI_API_KEY
```

### Production build

```bash
npm run build
sh scripts/serve.sh 3000     # standalone server, no env
```

### Docker

```bash
docker build -t medsupply-ai .
docker run -p 8080:8080 medsupply-ai                       # engine only
docker run -p 8080:8080 -e GEMINI_API_KEY=... medsupply-ai # with Gemini
```

### Google Cloud Run

```bash
gcloud run deploy medsupply-ai \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --set-env-vars GEMINI_MODEL=gemini-2.5-flash-lite \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest   # optional; omit to run engine-only
```

Or use Cloud Build: `gcloud builds submit --config cloudbuild.yaml`. This needs an Artifact Registry repo `medsupply` in the region.

**Environment variables** (all optional): `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash-lite`), `AI_RATE_LIMIT_PER_MIN` (default 12). `PORT` is set by Cloud Run.

## 6. Testing

```bash
npm test               # Vitest: engine, example, CSV, AI (Gemini mocked), API routes, rate limit/cache
npm run test:e2e       # Playwright e2e of the main flow + axe-core WCAG 2.1 AA scans (needs a running server)
npm run lint && npm run typecheck && npm run format:check
```

- **Unit tests** cover every engine function, including the official A/B/C example. Also covered: constraint failures, shelf-life rule, rejected-transfer re-planning, what-if effects and determinism.
- **Gemini tests** use a mocked `fetch` and check: structured-output config, key in header, 404 → fallback model, timeout, invalid JSON, schema failure, safety block, cache hit, citation filtering, and injection guard (no network call).
- **API route tests** cover: zod validation (400), wrong content type (415), oversized body (413), rate limit (429), engine-only fallback, and CSV import (200/422).
- **E2E + accessibility** (`scripts/e2e.mjs`): runs axe on all 8 screens at 1440 px and 390 px, plus the open reject dialog, assistant panel, active what-if and CSV error state. It also tests the skip link, sorting with `aria-sort`, approve/reject with audit log, CSV download, persona scoping, the assistant answering and refusing injection, CSV import and the A/B/C dataset.
- **CI**: `.github/workflows/ci.yml` runs lint, format, typecheck, unit tests, `npm audit --audit-level=high`, build, then e2e + axe.

## 7. Accessibility

- Landmarks (`header`, `nav`, `main`, `footer`), a skip link, `lang="en-IN"`, and one `h1` per page with ordered headings.
- Visible 3 px focus rings on everything. Every control has a label. Tables have captions, `scope`, and sort buttons with `aria-sort`. Scroll regions can be focused.
- **Status never relies on colour alone.** Risk badges combine a shape icon with text (octagon = critical, triangle = high, half-circle = medium, check = low). Changes show ▲/▼ with screen-reader text.
- Charts are `role="img"` with `<title>` and `<desc>` summaries, plus a "Show chart data as a table" alternative. The map has a list alternative.
- The assistant is a labelled dialog with an `aria-live` log. Esc closes it and focus returns to the launcher. The reject dialog uses native `<dialog>` (focus trap, Esc).
- Colours meet WCAG AA: charcoal on white is 18.8:1, dark red #BD0000 on white 6.6:1, dark blue #0443B5 on white 8.5:1, muted #4A4D4F on white 8.5:1. **Cyan #36C5F0 is used only behind charcoal text** (9.3:1) and never for text.
- `prefers-reduced-motion` is respected, and transitions are ≤ 0.25 s.

## 8. Security

- A **per-request nonce CSP** (`src/proxy.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`.
- API routes get `default-src 'none'`. Other headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, HSTS, COOP/CORP and a restrictive `Permissions-Policy`. `X-Powered-By` is removed.
- **zod validation on every API route.** Content-type, body size and array/string caps are enforced, and CSV rows are validated per field.
- Secrets are server-only (`import "server-only"` in the Gemini client). `.env*` is git-ignored and only `.env.example` with placeholders is committed. `/api/health` reports whether AI is on, never the key.
- CSV export neutralises spreadsheet formula injection. React escapes all model output, and no HTML from the model is rendered.
- `npm audit`: 0 vulnerabilities at the time of submission.

## 9. Efficiency

- The engine is pure and in-memory, about 50 ms for the whole district (6 × 14 items × 60–180-day simulations). The client recomputes with `useMemo` only when the dataset, scenario, persona or decisions change. The server memoises analyses in an LRU/TTL cache.
- Gemini results are cached for 10 minutes by prompt hash. The deterministic fallback costs nothing.
- The forecast chart and assistant are **lazy-loaded** with `next/dynamic`. The seeded dataset is generated from a PRNG instead of shipping data files.
- Runtime dependencies: `next`, `react`, `react-dom`, `zod`, `server-only`. No chart or UI libraries.

## 10. Design system ("Nudge") adherence

- White surface, charcoal `#111212` text, **vivid cyan `#36C5F0` only on primary actions** (square 0 px radius, 48 px tall, 16 px padding, charcoal label). Dark blue `#0443B5` is used for info and medium risk, and dark red `#BD0000` for critical/high risk.
- Type scale: headline-display 150 px / headline-lg 120 px (uppercase, −0.025em) on desktop, 80 / 56 px on mobile. Inter Display headline-md 68 px and headline-sm 40 px (500, −0.03em). Handwritten title-lg in _Just Me Again Down Here_ 32 px. label-md Inter Display 16 px / 500. DM Mono 16 px / 500 for numbers.
- 10 px radius, the specified three-layer shadow, 8/16/24 spacing, 100 px desktop page margin (48 px tablet, 16 px mobile), breakpoints 810 and 1200 px.

**Deviations (documented on purpose):**

1. **Body text is 16 px minimum** (the design system says 12 px) because Accessibility is scored. Small text hurts low-vision users and fails mobile legibility.
2. **Flux Variable → Anton.** We couldn't verify a free, licensed web distribution of the exact "Flux Variable" face used by the template. An OFL pixel font named Flux exists, but it covers only ~68 glyphs and its weight axis doesn't match. Anton (Google Fonts, OFL), a heavy condensed display face, stands in via the `--font-flux` CSS variable. Because Anton has a single weight, `font-weight: 1000` is declared with `font-synthesis: none` so the browser renders Anton's natural heavy cut instead of faux-bolding.
3. **Display line-height 0.88 instead of 0.8.** Anton's taller caps collide between lines at 0.8.
4. **headline-sm on mobile is 28 px** (the spec gives only the 40 px desktop size) so it stays readable at 390 px.

## 11. Assumptions

- **Data is simulated.** It covers six real towns in Tumakuru district, Karnataka, at approximate coordinates. Medicines come from **NLEM 2022** with simulated unit prices. Lead times are 10–28 days from the state warehouse (KSMSCL-style). PHC Urdigere's ILR is assumed to be under repair to show the cold-chain constraint.
- "Today" is fixed at **9 Dec 2026** so results are reproducible. History is 90 days of daily issues, assuming consumption ≈ dispensing, with no censoring from past stockouts.
- Road distance is haversine × 1.35, travel is 35 km/h plus 0.5 h handling, and the vaccine-carrier hold time is 3 h by default. All of these are adjustable in the what-if screen.
- Lead time is deterministic (variability is modelled via the supplier-delay lever). Safety stock covers demand variability only.
- Approvals and the audit log live in the browser (`localStorage`). A real deployment would use authenticated roles (e.g. Google Identity) and a database such as Firestore. Nothing is dispatched or purchased.
- Rate limiting and caches are in-memory per Cloud Run instance. Use Cloud Armor or Memorystore for global limits.

## 12. Project structure

```
src/
  app/                 routes (/, /stockouts, /expiry, /transfers, /procurement, /facilities, /simulator, /data) + api/
  components/          layout, views, charts, assistant, ui primitives, state (AppState)
  lib/engine/          forecast, inventory (FEFO, SS/ROP, risk), item, network, redistribution, procurement, expiry, explain, analyze, csv, exports
  lib/ai/              context (grounding), gemini (client), brief, assistant, sanitize
  lib/server/          analysis memo, http helpers (zod body parsing), rate limiter, TTL cache
  lib/data/            catalog (facilities + NLEM medicines), seed (Tumakuru), example (A/B/C)
  proxy.ts             nonce-based CSP
tests/                 Vitest suites
scripts/               e2e.mjs (Playwright + axe), shots.mjs (screenshots), serve.sh
```

MIT licensed. Built for PromptWars × TCU.
