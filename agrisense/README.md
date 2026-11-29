# AgriSense — Crop Suitability Under Changing Soil and Weather Conditions

A complete, reproducible college ML project: a **real trained classifier**, a **FastAPI** inference
service, and a **React/TypeScript** dashboard. The system predicts crop labels from seven soil and
weather measurements, ranks alternatives, and explicitly reports when evidence is weak.

> **Scientific boundary:** this is classification from historical dataset labels. A model probability
> is **not** a measured probability of crop survival, yield, profitability or agronomic suitability.
> The robustness lab studies sensitivity to changed measurements; it does **not** forecast future
> climate or prove climate-change resilience.

---

## 1. What is implemented

| Area | Deliverable |
|---|---|
| Data | Configurable CSV loader, schema validation, profiling, fingerprint, duplicate/conflict checks |
| ML | 60/20/20 stratified split, leakage-safe pipelines, 7-model CV comparison, GridSearchCV, sigmoid calibration, repeated permutation importance |
| Trust | Training-only scaled k-NN support detector, validation-chosen abstention thresholds, perturbation stability |
| Backend | FastAPI with typed schemas, CORS, request limits, structured logs, auto docs, live pincode/mandi lookups and a profit-advisor endpoint |
| Frontend | Fourteen responsive pages including guided examples, evidence, measurement checks and a location-aware profit advisor; real charts, real API responses, loading/error/model-missing states |
| Experiments | Target crop search, nearest training evidence, uncertainty-range ranking, dataset-derived fertilizer focus, browser-local notebook, comparison workspace, printable report and guided demo |
| Tests | pytest (data/model/API/new experiments) + Vitest (API client, saved records, prediction UI, responsive layout) |
| Deployment | Backend and frontend Dockerfiles, Docker Compose with single-origin nginx proxy, Render path |
| Docs | This README, `PROJECT_REPORT.md`, `ARCHITECTURE.md`, `STAGE_CHECKLIST.md`, `data/DATASET.md` |

---

## 2. Repository structure

```
agrisense/
  backend/
    app/{main.py,config.py,schemas.py,inference.py,market.py}
    Dockerfile
  frontend/
    src/{api.ts,types.ts,pages,components,hooks.ts,lib}
    Dockerfile, nginx.conf, package.json
  ml/
    config.py, data.py, features.py, experiments.py, tuning.py,
    evaluate.py, support.py, policy.py, robustness.py, eda.py, train.py,
    search.py, evidence.py, measurement.py, fertilizer.py
  scripts/
    demo.ps1 (short college-demo launcher)
  data/
    Crop_recommendation.csv, DATASET.md, splits.csv
  models/
    inference_bundle.joblib, metadata.json, metrics.json, feature_importance.json
  reports/
    dataset_profile.json, eda.json, model_comparison.json,
    tuning_and_calibration.json, support_report.json, abstention_policy.json,
    validation_metrics.json, test_metrics.json, abstention_evaluation.json,
    robustness_report.json, training_log.txt, figures/
  notebooks/EDA.ipynb
  tests/
  requirements.txt, docker-compose.yml, .env.example
  README.md, PROJECT_REPORT.md, ARCHITECTURE.md, STAGE_CHECKLIST.md
```

Generated reports are kept separate from application source code.

---

## 3. Dataset

The supplied Kaggle CSV is copied to `data/Crop_recommendation.csv`. Observed directly:

- **2,200 rows**, **22 crop classes** (100 rows each)
- Columns: `N, P, K, temperature, humidity, ph, rainfall, label`
- **0 missing values**, **0 exact duplicates**, **0 conflicting feature-label rows**
- SHA-256: `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e`

Units follow the source data card: °C, %, pH and mm. Nutrients remain on the **dataset nutrient
scale** — no mg/kg or kg/ha is invented, and rainfall has no invented time period. See
`data/DATASET.md` for full provenance and caveats.

If the CSV is unavailable, place it at `data/Crop_recommendation.csv` or set
`AGRISENSE_DATASET` to its absolute path. **No synthetic data is generated.**

---

## 4. Setup (local)

Python 3.14 and Node 24 were used during development.

```powershell
cd D:\Clg_Project\agrisense
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

macOS/Linux equivalent:

```bash
cd agrisense
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Exact package versions actually used are pinned in `requirements.txt` and recorded in
`models/metadata.json` (`package_versions`).

---

## 5. Train the model (one command)

```powershell
# from D:\Clg_Project\agrisense

```

```bash
python -m ml.train
```

This single workflow: verifies the dataset → writes EDA → makes the reproducible split →
compares seven classifiers (original and engineered feature sets) → tunes with GridSearchCV →
fits sigmoid calibration → fits the support detector → selects validation thresholds → computes
permutation importance and robustness experiments → saves and reload-checks the joblib bundle →
**only then** evaluates the frozen system on the held-out test partition.

Logs: `reports/training_log.txt`. Artifacts: `models/`. To refresh the result sections of the
college report from those artifacts, run:

```powershell
.\.venv\Scripts\python.exe -m ml.generate_report
```

---

## 6. Run the application

### Terminal 1 — FastAPI backend

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host :: --port 8000
```

`::` binds IPv6 (including `localhost` / `::1`) on Windows. Inside Docker keep `0.0.0.0`;
the container's published port is reached over IPv4 from the host.

### Terminal 2 — React frontend

```powershell
cd frontend
npm install
npm run dev
```

Create `frontend/.env.development` (or copy the root `.env.example` values) with:

```
VITE_API_BASE_URL=http://localhost:8000
```

Verified local URLs (see the final section of this README for the run log):

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- API documentation (Swagger): `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

### Production build (two origins)

```powershell
cd frontend
npm run build
npm run preview        # http://localhost:4173
```

Set `VITE_API_BASE_URL` to the public backend URL before building.

---

## 6b. Upgraded workspace and short demo script

After starting both services (section 6), use these routes:

| Route | Purpose |
|---|---|
| `/predict` | Seven measurements, ranked crops, support/stability, **Show supporting examples**, save, open report or open the profit advisor |
| `/profit-advisor` | Pincode location, live mandi price signal, farmer-entered yield/cost, profit-backed shortlist and dataset-derived nutrient focus |
| `/target` | Target Crop Explorer: lock measurements, bounded training-supported search, original vs proposed values |
| `/measurement-check` | Enter uncertainty ranges, rank measurements by observed model-output sensitivity |
| `/fields` | My Fields: browser-local save, search, edit, delete, load, rerun, CSV/JSON export |
| `/compare` | Compare up to three saved profiles with aligned charts and a readable table |
| `/report` | Print-friendly individual prediction report (browser **Save as PDF**) |
| `/demo` | Guided walkthrough using real dataset rows and live backend predictions |

Short PowerShell launcher (or follow the same commands manually):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo.ps1
```

Manual demo sequence:

1. Open `http://localhost:5173/demo` and run each step. The supported row, low-support row and
   two-row comparison are real dataset rows; every result comes from the FastAPI backend.
2. Open `/predict`, choose **Show supporting examples**, then **Save to My Fields**.
3. Open `/target`, lock one measurement and search for another crop. The page states that this
   is a model experiment and that its smallest change is only the smallest found by the search.
4. Open `/fields`, rerun the saved profile, then open `/compare` with two or three profiles.
5. Open `/report` and use **Print / Save as PDF**.

Scientific boundaries are repeated in the UI: nutrient units stay on the undocumented dataset
scale, rainfall has no invented time period, model probabilities are not field probabilities, and
sensitivity is not accuracy.

---

## 7. Tests

```powershell
# Python suite
.\.venv\Scripts\python.exe -m pytest -q

# Frontend unit/component tests and production build
cd frontend
npm test
npm run build
```

Tests cover schema validation, target leakage, disjoint splits, saved-model consistency, feature
order, probability alignment, all API endpoints, physical versus distributional validation,
missing artifacts, bounded simulations, reproducibility, abstention rules, pincode/location
lookup, live-price failure handling, the fertilizer nutrient focus, profit ranking, API-client
calls, prediction rendering, profit-advisor rendering, error states and responsive navigation.

---

## 8. Docker / single-origin deployment

```powershell
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`
- Docs: `http://localhost:8000/docs`

In the Compose setup, nginx serves the built React app and proxies `/api`, `/health`, `/docs`
and `/openapi.json` to FastAPI, so the browser uses one origin. Build the frontend with an empty
`VITE_API_BASE_URL` for this mode (Compose already does this).

### Public deployment path (Render — requirements verified 2026-11-20)

1. Push this folder to GitHub/GitLab. Commit `models/inference_bundle.joblib` and the JSON
   artifacts, or run training in CI before deploy; the API does **not** train at startup.
2. **Backend:** `New → Web Service`, language **Docker**, Dockerfile path `backend/Dockerfile`.
   Set health check path to `/health`. The Dockerfile honours Render's `$PORT` variable.
   Environment variables: `AGRISENSE_CORS_ORIGINS=https://<your-frontend>.onrender.com`.
3. **Frontend:** `New → Static Site`, root directory `frontend`, build command
   `npm ci && npm run build`, publish directory `dist`. Set the **build-time** variable
   `VITE_API_BASE_URL=https://<your-backend>.onrender.com` and add an SPA rewrite `/* → /index.html`.
4. Open the backend `/health` URL first; only report a public frontend URL after it loads real data.

Render docs checked: Docker builds with a Dockerfile path, web services bind `0.0.0.0` and use
`$PORT` (default 10000), health check paths are configurable, and static sites use a build
command plus publish directory with Vite env vars baked at build time.

No secrets are required for the core project. Keep `.env` out of source control (`.gitignore`).

---

## 9. Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `AGRISENSE_DATASET` | Absolute path to the Kaggle CSV | `data/Crop_recommendation.csv`, then workspace root |
| `AGRISENSE_MODEL_PATH` | Path to the joblib bundle | `models/inference_bundle.joblib` |
| `AGRISENSE_CORS_ORIGINS` | Comma-separated allowed origins | localhost dev ports |
| `AGRISENSE_LOG_LEVEL` | Backend log level | `INFO` |
| `AGRISENSE_MAX_SIMULATIONS` | Hard cap for robustness requests | `500` |
| `AGRISENSE_MAX_REQUEST_BYTES` | Request-size limit | `131072` |
| `VITE_API_BASE_URL` | Frontend API origin (empty = same-origin `/api`) | `http://localhost:8000` |

Training operations are intentionally absent from public API routes.

---

## 10. API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service and artifact status |
| GET | `/api/metadata` | Feature order, units, classes, thresholds, versions, fingerprint |
| GET | `/api/metrics` | CV, validation, held-out test and abstention results |
| GET | `/api/feature-importance` | Repeated permutation importance with variability |
| GET | `/api/eda` | Real dataset charts and quality summary |
| GET | `/api/figure/{filename}` | Generated PNG figures from `reports/figures/` (allow-listed names) |
| POST | `/api/predict` | Decision, ranked crops, probabilities, support, stability |
| POST | `/api/robustness` | Bounded one-feature or joint simulations |
| POST | `/api/scenarios` | Hypothetical warmer / drier / humider scenarios |
| POST | `/api/target-search` | Constrained what-if search for a chosen crop (exploration only) |
| POST | `/api/evidence` | Five nearest real training rows and per-measurement differences |
| POST | `/api/measurement-check` | Sensitivity to a plausible range around each measurement |
| GET | `/api/demo-examples` | Real dataset rows for the guided walkthrough and form picker |
| GET | `/api/market-support` | Live mandi states, source name, unit and coverage note |
| POST | `/api/location` | Six-digit pincode → editable state and postal district |
| POST | `/api/fertilizer-guide` | N/P/K comparison with recorded examples of one crop |
| POST | `/api/profit-advisor` | Live price + farmer economics + model preference shortlist |

Interactive docs: `/docs`. Invalid physical inputs return `422`; out-of-distribution but
physically valid inputs return a decision with warnings. Negative Celsius is accepted.

### Farmer-facing tools

Four end-user tools sit on top of the same frozen model:

1. **Guided example picker** (`frontend/src/components/GuidedExamplePicker.tsx`): the prediction form
   starts with real dataset rows from `/api/demo-examples`; users adjust any measurement afterwards.
   The full walkthrough remains available at `/demo`.
2. **Supporting evidence** (`frontend/src/components/EvidencePanel.tsx`): after a prediction,
   "Show supporting examples" reveals the five nearest real training rows, neighbour-label agreement
   and scaled differences for each measurement.
3. **Smart measurement check** (`/measurement-check`): enter lower/upper bounds for a soil test or
   sensor reading and see how often the model's top crop changes. This is sensitivity testing, not
   a guarantee of accuracy.
4. **Location and profit advisor** (`/profit-advisor`): resolve a pincode, fetch a live wholesale
   mandi modal price, combine it with the yield and cost *you enter*, and rank the eight
   model-preferred crops by model-weighted gross margin. Its fertilizer card compares your N/P/K
   with recorded examples of the leading crop.

**Live-data boundary.** Prices come from the keyless [Mandi Price API](https://mandi-api.onrender.com/v1),
which mirrors data.gov.in / AGMARKNET for five states: Maharashtra, Uttar Pradesh, Punjab,
Madhya Pradesh and Karnataka. Pincode lookup uses the India Post pincode API. The upstream service
does not provide a working quantities endpoint here, so the app calls the price a **market signal**,
not measured demand. Gross margin is `entered yield × wholesale modal price − entered cost`; it
excludes farm-gate differences, transport, grading, labour, credit and risk. The crop classifier's
abstention gate still applies: an abstaining input produces an exploratory shortlist, never a
planting recommendation.

**Fertilizer boundary.** The dataset contains crop labels and seven measurements, not field trials,
fertilizer products, kg/ha doses or application schedules. The nutrient focus therefore reports
where N/P/K sit relative to recorded examples of that crop and tells the farmer to confirm a plan
with a local extension officer. No product, dose, timing or schedule is invented.

`AGRISENSE_MARKET_API_BASE`, `AGRISENSE_LOCATION_API_BASE` and
`AGRISENSE_MARKET_CACHE_SECONDS` can override the external sources and their 30-minute cache.

---

## 11. Interpretation rules

- `recommendation_available`: no gate triggered.
- `caution`: at least one warning, but no severe evidence.
- `abstain`: severe evidence (low support, sparse/conflicting neighbours, low probability,
  ambiguous top two, or unstable perturbations). Ranked crops are shown as **untrusted model outputs**.

Coverage and accepted-error tradeoffs are measured on the frozen test set, but they are not
guaranteed real-world risk levels.

Additional boundaries for the upgraded workspace:

- Target search is a finite model experiment; it never claims a mathematically minimal change.
- Nearest training examples show dataset similarity, not proof of field suitability.
- Measurement sensitivity is not accuracy and does not guarantee that remeasurement helps.
- My Fields records belong to the **current browser only**; exports are the portable copy.
- Guided demo examples are real rows from the supplied dataset; the walkthrough does not fabricate outputs.

---

## 12. References

1. Atharva Ingle, *Crop Recommendation Dataset*, Kaggle, Apache 2.0. https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset
2. scikit-learn documentation: pipelines, cross-validation, calibration, permutation importance. https://scikit-learn.org/stable/
3. FastAPI documentation. https://fastapi.tiangolo.com/
4. React, Vite, Tailwind CSS and Recharts documentation.
5. Render documentation: Docker deploys, web services and static sites (checked 2026-11-20).

---

## 13. Actual verification run log (2026-11-20)

All results below were produced locally; nothing is estimated or copied from a tutorial.

### Environment

- Python **3.14.7**, Node **24.21.0**, npm **11.19.0**
- Dataset SHA-256: `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e`
- Run from `D:\Clg_Project\agrisense`

### Training

`.\.venv\Scripts\python.exe -m ml.train` finished successfully:

- Split: train 1,320 / validation 440 / test 440
- Selected model: sigmoid-calibrated `random_forest` (original seven features)
- Validation macro F1 **0.9909**, held-out test macro F1 **0.9931**
- Test accuracy **99.3%**, top-3 accuracy **100%**, coverage **95.7%**
- Saved-bundle prediction consistency check passed

`python -m ml.generate_report` filled `PROJECT_REPORT.md` from these artifacts.

### Tests and build

| Check | Actual result |
|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q` | **33 passed**, 1 non-blocking Starlette/httpx deprecation warning |
| `npm test` (Vitest) | **14 passed** in 4 test files (API client, saved records, prediction UI, shared states) |
| `npm run build` | **Passed**; Vite emitted only a chunk-size advisory (>500 kB JS) |

### Verified live URLs

Both services were started locally with dual-stack binding (`--host ::`) and every URL
below returned HTTP **200** through `localhost`:

| URL | Status | Evidence |
|---|---|---|
| `http://localhost:8000/health` | 200 | Model loaded, fingerprint reported |
| `http://localhost:8000/docs` | 200 | Swagger UI |
| `http://localhost:8000/openapi.json` | 200 | OpenAPI schema |
| `http://localhost:8000/api/metadata` | 200 | 21 kB real metadata payload |
| `http://localhost:8000/api/metrics` | 200 | Real validation/test metrics |
| `http://localhost:8000/api/feature-importance` | 200 | Repeated permutation ranking |
| `http://localhost:8000/api/eda` | 200 | Real dataset charts |
| `http://localhost:8000/api/figure/boxplots_by_crop.png` | 200 | 189 kB generated PNG |
| `http://localhost:5173/` | 200 | React SPA entry |
| `http://localhost:5173/predict` | 200 | Client-side route |
| `http://localhost:5173/robustness` | 200 | Client-side route |

The Vite-served API module was also checked: it contains `http://localhost:8000`, confirming
that the dashboard calls the real backend rather than mocked data.

### Live API smoke test

Using the real example row from `/api/metadata`:

- `POST /api/predict` → `recommendation_available`, crop `coffee`, 3 ranked candidates,
  supported input, stability retention `1.0` over 16 simulations.
- `POST /api/robustness` (neighborhood method) → 20 samples, retention `1.0`, unsupported fraction `0.0`.
- `POST /api/scenarios` → 4 hypothetical scenarios with exact recorded changes.

### Deployment status

- Dockerfiles, Compose, `.dockerignore` files and nginx single-origin proxy are included.
- Docker CLI was **not available in this environment**, so `docker compose up --build` was **not executed locally**.
- No public cloud deployment was performed; therefore **no public URL is claimed**. Follow section 8 to deploy and verify one.
