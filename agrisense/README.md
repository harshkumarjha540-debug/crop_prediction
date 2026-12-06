# AgriSense — crop evidence dashboard and farmer tools

A reproducible college ML project: a **real trained classifier**, a read-only **FastAPI** service,
and a **React (JavaScript)** site with eight analysis routes plus per-crop detail pages. The original
five evidence pages are kept intact; farmer-facing language, location, fertilizer and Help pages are
added around them. The system accepts seven soil/weather measurements, shows model evidence, and says
**“Insufficient evidence for a confident recommendation”** when the decision gates do not support a
confident output.

> **Scientific boundary:** this is classification from historical dataset labels. A model probability
> is **not** a measured probability of crop survival, yield, profit or agronomic suitability.
> “Commonly grown here” comes from published district crop-area statistics, not from the classifier.
> Robustness results are hypothetical sensitivity checks, not accuracy or future climate forecasts.

---

## 1. User-facing routes

| Route | Deliverable | Real evidence source |
|---|---|---|
| `/` | **Dashboard** — guest-accessible project overview, login CTA for guests, and signed-in user summary with latest recommendation | `/api/auth/me`, `/api/metadata`, `/api/metrics` |
| `/register` | **Register** — create a user account with server-side validation and hashed password storage | `/api/auth/register` |
| `/login` | **Login** — session-based sign-in; guest recommendation CTA returns here and resumes `/recommend` after login | `/api/auth/login` |
| `/recommend` | **Crop recommendation** — auth-required form submission that predicts crop, saves input/prediction to MySQL, and updates UI without full reload | `/api/predict`, `/api/auth/me` |
| `/history` | **My History** — auth-required per-user recommendation history with helpful empty state | `/api/recommendations/history` |
| `/classify` | **Legacy route** — redirects to `/recommend` | — |
| `/crops/:cropSlug` | **Crop details** — a credited photo and plain-language origin, growing conditions, NPK roles, planting/harvest, uses and references for each saved class; reached by “View Details” beside a predicted crop | Bundled crop guide (`frontend/src/data/cropDetails.js`) and cited agricultural sources |
| `/location` | **Find crops by area** — searches village/town/district/six-digit PIN, asks for a season, and shows locally common crops with reasons and sources | `/api/location/search`, `/api/location/crops` |
| `/fertilizer` | **Fertilizer guidance** — uses crop, stage, location, unit-labelled soil test and weather timing; withholds unsupported rates | `/api/fertilizer-guidance`, `/api/location/weather` |

| `/guidance` | **When to abstain** — plain-language explanation of low confidence, close predictions, unfamiliar inputs, unstable results and invalid data | Frozen gates from `/api/metadata` and `/api/metrics` |
| `/help` | **How to use** — plain-language guide in all six languages, with one labelled example and low-confidence behaviour | Translated UI guide |

The language selector is in both the desktop header and the mobile header/menu area. It offers
English, हिन्दी, বাংলা, मराठी, తెలుగు and தமிழ், shows each language in its own script, translates
navigation, forms, results, errors, sources and Help, and persists the choice in local storage.
Changing language keeps entered values. Unknown frontend routes redirect to `/`; removed API paths
return `404`.

---

## 2. Repository structure

```text
agrisense/
  backend/
    app/{main.py, config.py, schemas.py, inference.py, geo.py, fertilizer.py}
    Dockerfile
  frontend/
    src/
      pages/{Dashboard, Classifier, CropDetails, Location, Fertilizer,
             Guidance, Help}.jsx
      components/{Layout, LanguageSelector, FeatureForm, SourceList, ui}.jsx
      i18n/{translations.js, names.js, index.jsx, locales/}
      state/AnalysisContext.jsx
      data/{cropDetails.js, cropPhotos.js}
      lib/{validation, interpretation, cropKey}.js
      api.js, App.jsx
    Dockerfile, nginx.conf, package.json
  ml/
    config.py, data.py, features.py, experiments.py, tuning.py,
    evaluate.py, support.py, policy.py, robustness.py, eda.py, train.py
  scripts/{demo.ps1, build_geo_data.py}
  data/
    Crop_recommendation.csv, DATASET.md, splits.csv
    geo/{place_index.json, district_crop_summary.json,
         india-postal-lgd-mapping.csv, upag_district_crop_area_raw.csv}
    agronomy/fertilizer_guidance.json
  models/inference_bundle.joblib, metadata.json, metrics.json, feature_importance.json
  reports/  # training/evaluation artifacts, not user-facing pages
  notebooks/EDA.ipynb
  tests/
  requirements.txt, docker-compose.yml, .env.example
  README.md, ARCHITECTURE.md
```

Training code and artifacts are retained so the bundle can be rebuilt. Public API routes are
read-only; no route trains a model or serves generated figures. The geo data is generated once and
bundled offline; only the optional weather lookup makes a live network request.

---

## 3. Dataset and offline data sources

### 3.1 Classifier dataset

The supplied Kaggle CSV is copied to `data/Crop_recommendation.csv`. Observed directly:

- **2,200 rows**, **22 crop classes** (100 rows each)
- Columns: `N, P, K, temperature, humidity, ph, rainfall, label`
- **0 missing values**, **0 exact duplicates**, **0 conflicting feature-label rows**
- SHA-256: `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e`

N/P/K stay on the **dataset nutrient scale** — no mg/kg or kg/ha is invented. Temperature is °C,
humidity is %, pH is a pH value and rainfall is mm; the rainfall **measurement time period is not
documented**, so daily weather forecasts are never passed into this field. The dataset contains
crop labels, not field trials, yield or survival outcomes. See `data/DATASET.md`.

If the CSV is unavailable, place it at `data/Crop_recommendation.csv` or set `AGRISENSE_DATASET`
to its absolute path. **No synthetic data is generated.**

### 3.2 Location lookup

| Source | Coverage and use | Licence |
|---|---|---|
| [India Postal Pincode Dataset](https://github.com/bilal-webdev/india-postal-pincode-dataset) | 13,653 place names and 18,839 PIN records; every village/town/block/district/state entry is searchable and carries its district LGD code. Ambiguous block names are shown for confirmation. | MIT |
| [Crop-wise Area, Production & Yield (UPAG)](https://ckandev.indiadataportal.com/dataset/area-production-yield-apy), DES, Ministry of Agriculture & Farmers Welfare | Recent years 2021-22 to 2024-25; Kharif/Rabi/Summer; average reported hectares per district-season; top six crops kept. 652 districts in the bundled summary. | Open Data Commons Attribution |

`scripts/build_geo_data.py` reproduces `data/geo/`. Re-run it when refreshing the bundled sources.
UPAG rows are joined to postal district LGD codes by normalized **state + district name**; the UPAG
`district_code` column is a different numbering system and is never used as the API key. 99 UPAG
district names have no unique postal match and are excluded from the crop summary rather than being
attached to the wrong district. Location crops are labelled **“Commonly grown here”**, include a
short area/share reason and a source citation, and are never presented as classifier predictions or
validated agronomic rankings. A valid PIN or place without a matched UPAG row still resolves to its
district/state and reports that crop data is unavailable instead of inventing crops.

### 3.3 Weather context

Weather uses the keyless [Open-Meteo Geocoding and Forecast APIs](https://open-meteo.com/en/docs)
(OpenMeteo GmbH, CC BY 4.0, free non-commercial use, rate-limited). The API requests current
temperature/humidity and three daily precipitation values for Asia/Kolkata, caches each location
for 30 minutes, and displays the source and observation date. Weather is used **only** to time
fertilizer application; it never enters the model's rainfall field. If geocoding is ambiguous or the
service is unavailable, the form asks the user to enter weather manually.

### 3.4 Fertilizer guidance

`data/agronomy/fertilizer_guidance.json` contains source-cited rules from TNAU soil ratings and crop
guides and ICAR-published wheat/maize guidance. Soil N/P/K must use explicit **kg/ha** units; the
model's undocumented nutrient scale is not accepted as a fertilizer soil-test unit. A numeric rate
is shown only for `rice|tamil nadu`, `ragi|tamil nadu`, `wheat|national` and `maize|national` when
the unit and all N/P/K values are present. Unsupported crop/region combinations, missing units and
missing values withhold the rate and list exactly what to check next. Every recommendation is
accompanied by its publisher, title, URL and what it was used for.

---

## 4. Setup

Python 3.14 and Node 24 were used during development. From `D:\Clg_Project\agrisense`:

```powershell
python -m venv .venv
python -m venv venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

The second command above preserves an alternate `venv` directory name if that is your local
convention; all commands below use `.venv`. Exact package versions are pinned in `requirements.txt`
and recorded in `models/metadata.json` (`package_versions`).

macOS/Linux equivalent:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Frontend install:

```powershell
cd frontend
npm install
```

---

## 5. Train the model

```powershell
# from D:\Clg_Project\agrisense
.\.venv\Scripts\python.exe -m ml.train
```

This workflow verifies the dataset → writes EDA → makes the reproducible split → compares seven
classifiers → tunes with GridSearchCV → fits sigmoid calibration → fits the support detector →
selects validation thresholds → computes permutation importance and robustness experiments → saves
and reload-checks the joblib bundle → evaluates the frozen system on the held-out test partition.

Logs: `reports/training_log.txt`. Runtime artifacts: `models/`. The API serves the saved bundle;
it does not retrain at startup. To rebuild only the offline location files:

```powershell
.\.venv\Scripts\python.exe scripts\build_geo_data.py
```

---

## 6. Run the application

### Terminal 1 — FastAPI backend

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host :: --port 8000
```

`::` binds IPv6 (including `localhost` / `::1`) on Windows. Inside Docker keep `0.0.0.0`.

### Terminal 2 — React frontend

```powershell
cd frontend
npm run dev
```

Create `frontend/.env.development` with:

```text
VITE_API_BASE_URL=http://localhost:8000
```

Local URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- API documentation: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

Production build:

```powershell
cd frontend
npm run build
npm run preview
```

Set `VITE_API_BASE_URL` to the public backend URL before building, or leave it empty for the
single-origin nginx proxy used by Docker Compose.

---

## 7. College-presentation demo walkthrough

A short launcher starts both services and opens the dashboard:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo.ps1
```

Suggested four-minute sequence:

1. **Change language.** Use the header selector to switch English → हिन्दी → বাংলা; refresh to show
   persistence. Enter values before switching to show that inputs stay in place.
2. **Classify.** Open `/classify`, choose **Use dataset example**, and run the prediction. Show the
   decision gates, then open `/` to see the same result beside input ranges and validation context.
3. **Find crops by area.** On `/location`, search `517001` (Chittoor), `Coimbatore`, an ambiguous
   place name and `110001` (a valid Delhi PIN with no UPAG crop row). Choose a district and
   Kharif/Rabi/Summer; point out the **Commonly grown here** label, reason, source and separation
   from model predictions.
4. **Fertilizer guidance.** On `/fertilizer`, choose rice/Tamil Nadu, enter unit `kg/ha` with N, P, K
   and pH, then fetch location weather or enter rain manually. Show the cited rate and timing; then
   switch crop to an unsupported combination to show the withheld rate and exact next steps.
5. **Explain and protect.** Open `/guidance` for the abstention rules and how low-confidence
   results are handled.
6. **Help.** Open `/help` and show the same plain-language guide in the selected language, including
   the labelled example and low-confidence behaviour.

No page starts with a fabricated prediction or a hardcoded importance/accuracy value. Empty,
loading, validation, error, stale, model-missing, ambiguous-location, unavailable-weather and
uncertain states are explicit.

---

## 8. Decision rules and confidence

Frozen, validation-selected gates:

| Gate | Threshold |
|---|---|
| Minimum calibrated top-class probability | `0.30` |
| Minimum top-two margin | `0.05` |
| Minimum neighbours within support distance | `2` |
| Maximum neighbour-label conflict | `0.70` |
| Minimum label retention under small-change simulations | `0.60` |

A severe gate produces `abstain`: no recommended crop, no displayed confidence, and ranked outputs
marked as untrusted model signals. `caution` means a warning was recorded without a severe failure.
The frontend independently applies `confidenceSupported()` before displaying a probability: the
decision must not be abstain, all candidates must be trusted, inputs must be in range and locally
supported, and stability evidence must pass. A high probability alone is never enough.

Validation evidence is descriptive of this split only: held-out test macro F1 **0.9931** and
abstention coverage **0.9568** with error among accepted recommendations **0.0048**. These are not
guaranteed real-world risk levels.

---

## 9. API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Artifact status, model version and dataset fingerprint |
| GET | `/api/metadata` | Feature order, units, classes, thresholds, versions, fingerprint and perturbation presets |
| GET | `/api/metrics` | Cross-validation, validation, held-out test and abstention results |
| GET | `/api/feature-importance` | Saved repeated permutation importance with variability |
| POST | `/api/auth/register` | Create user account (name, email, unique email enforced, bcrypt-hashed password) |
| POST | `/api/auth/login` | Sign in with session cookie |
| POST | `/api/auth/logout` | Clear session |
| GET | `/api/auth/me` | Current user + latest recommendation summary |
| GET | `/api/recommendations/history` | Auth-required per-user recommendation history |
| POST | `/api/predict` | Auth-required prediction; saves inputs/prediction to MySQL under current user |
| POST | `/api/local-explanation` | Observed finite-difference responses for one input row |
| POST | `/api/robustness-suite` | Perturbations, boundary cases and missing/invalid validation cases |
| POST | `/api/location/search` | PIN/place match candidates with district, state, LGD code and message code |
| POST | `/api/location/crops` | Commonly grown crops for a district LGD code and season |
| POST | `/api/location/weather` | Short-range Open-Meteo timing context with source and observation date |
| POST | `/api/fertilizer-guidance` | Unit-aware, source-cited nutrient ratings, timing and supported rates |

Interactive docs are available at `/docs`. Physically invalid classifier inputs return `422`;
out-of-range but physically valid inputs are accepted, flagged as unfamiliar and evaluated by the
support detector. They are never silently clipped. A missing model artifact returns `503` with the
training command; missing bundled geo/guidance data and unavailable weather return `503` with their
specific next step. Removed endpoints such as `/api/eda`, `/api/scenarios`, `/api/target-search`,
`/api/evidence`, `/api/measurement-check`, `/api/demo-examples`, `/api/profit-advisor` and
`/api/figure/{filename}` are absent and return `404`.

---

## 10. Tests and verification

```powershell
# Python suite
.\.venv\Scripts\python.exe -m pytest -q

# Frontend unit/component tests and production build
cd frontend
npm test -- --run
npm run build
```

Last verified **2026-11-29**:

| Check | Result |
|---|---|
| `.venv` pytest | **69 passed**, 1 non-blocking Starlette/httpx deprecation warning |
| `npm test -- --run` | **30 passed** across 9 files |
| `npm run build` | **Passed**; Vite emitted only a chunk-size advisory (>500 kB JS) |
| i18n coverage audits | **0 missing** literal keys, **0 missing** code keys, **0 missing** dynamic artifact strings |

The Python tests cover schema and physical validation, target leakage, disjoint splits, saved-model
consistency, real artifact-backed endpoints, OOD abstention, finite-difference explanations,
bounded robustness runs, PIN/place ambiguity, invalid PIN codes, district crop labelling and
PIN-to-LGD key consistency, weather failure fallback, fertilizer unit gating, unsupported-rate
withholding, removed-route 404s and
missing-artifact handling. Frontend tests cover the eight navigation destinations, language
persistence and value retention, prediction/abstention rendering, confidence gating, global vs.
local explanation separation, robustness labeling, invalid PIN handling, ambiguous locations,
unavailable weather, withheld fertilizer rates, citations and low confidence.

Responsive checks covered the desktop header layout and the mobile drawer/compact language selector
breakpoints. Dockerfiles, Compose and the nginx proxy are included, but Docker CLI was not available
in this environment and no public deployment was performed. No public URL is claimed.

---

## 11. Environment variables and API keys

| Variable | Purpose | Default |
|---|---|---|
| `AGRISENSE_DATASET` | Absolute path to the source CSV | `data/Crop_recommendation.csv`, then workspace root |
| `AGRISENSE_MODEL_PATH` | Path to the joblib bundle | `models/inference_bundle.joblib` |
| `AGRISENSE_CORS_ORIGINS` | Comma-separated allowed origins | localhost dev ports |
| `AGRISENSE_LOG_LEVEL` | Backend log level | `INFO` |
| `AGRISENSE_MAX_SIMULATIONS` | Hard cap for robustness requests | `500` |
| `AGRISENSE_MAX_REQUEST_BYTES` | Request-size limit | `131072` |
| `AGRISENSE_ENVIRONMENT` | Deployment label | `local` |
| `VITE_API_BASE_URL` | Frontend API origin (empty = same-origin `/api`) | `http://localhost:8000` |

**No API keys or secrets are required.** The bundled location and crop data are offline. Open-Meteo
is keyless but free for non-commercial use, CC BY 4.0 and rate-limited; the 30-minute cache reduces
requests. Keep `.env` out of source control.

---

## 12. Limitations

- Model probabilities are classification outputs, not validated agronomic suitability.
- The classifier dataset has no field trials, yield, survival, forecasts, market prices or fertilizer
  application records; none of those recommendations are produced by the classifier.
- Location crops are area-based “commonly grown” statistics, not a suitability score for a specific
  field, and district coverage is limited to the bundled UPAG/postal overlap.
- Village/town matches use postal block names; the same block name can occur in several villages, so
  ambiguous matches must be confirmed by the user.
- Weather is a short-range timing context only. It is not a seasonal forecast and never replaces the
  classifier's undocumented rainfall time period. Missing or ambiguous weather triggers manual entry.
- Fertilizer rates are shown only where cited guidance covers the crop, region and kg/ha soil-test
  units; they are blanket published doses, not soil-test-adjusted prescriptions.
- Perturbation retention is hypothetical sensitivity, not accuracy or proof that remeasurement helps.
- Abstention thresholds are empirical decision gates selected on validation data, not physical or
  agronomic thresholds.
- Out-of-range inputs are flagged, not clipped; support decisions depend on the supplied training rows.
- Validation metrics describe the supplied split only and do not guarantee field performance.

---

## 13. References

1. Atharva Ingle, *Crop Recommendation Dataset*, Kaggle, Apache 2.0. https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset
2. scikit-learn documentation: pipelines, cross-validation, calibration, permutation importance. https://scikit-learn.org/stable/
3. FastAPI documentation. https://fastapi.tiangolo.com/
4. React, Vite, Tailwind CSS and Recharts documentation.
5. Bilal Shaikh, *India Postal Pincode Dataset*, MIT. https://github.com/bilal-webdev/india-postal-pincode-dataset
6. Directorate of Economics & Statistics, *Crop-wise Area, Production & Yield (UPAG)*, India Data Portal, Open Data Commons Attribution. https://ckandev.indiadataportal.com/dataset/area-production-yield-apy
7. Open-Meteo Geocoding and Forecast APIs, CC BY 4.0. https://open-meteo.com/en/docs
8. Tamil Nadu Agricultural University: soil rating chart, Crop Production Guide 2012, ragi cultivation guidance and fertilizer material content.
9. Indian Council of Agricultural Research: wheat/maize nutrient management and nitrogen timing circulars.
