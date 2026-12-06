# Architecture and data flow

```mermaid
flowchart LR
    A[Dataset CSV] --> B[Schema + quality validation]
    B --> C[Reproducible 60/20/20 stratified split]
    C --> D[Leakage-safe pipelines: impute, scale, optional ratios]
    D --> E[7-model cross-validation comparison]
    E --> F[GridSearchCV on training folds]
    F --> G[Sigmoid calibration assessed on validation]
    G --> H[Validation evidence + threshold selection]
    H --> I[Repeated permutation importance]
    I --> J[Frozen joblib bundle + JSON artifacts]
    J --> K[Read-only FastAPI service]
    K --> L1[/ suitability dashboard]
    K --> L2[/classify crop classifier]
    L2 --> C1[/crops/:cropSlug crop details]
    G3[Bundled crop guide + credited Commons photos] --> C1
    K --> L5[/importance feature rankings]
    K --> L6[/robustness tests]
    K --> L7[/guidance abstention explanation]

    P[Postal pincode dataset] --> Q[build_geo_data.py]
    U[DES/UPAG crop area] --> Q
    Q --> R[Offline place + district-crop JSON]
    R --> K
    K --> L3[/location commonly grown crops]
    W[Open-Meteo geocoding + forecast] --> K
    K --> L4[/fertilizer timing context]
    G2[TNAU/ICAR guidance JSON] --> K
    K --> L4
    K --> L8[/help + six-language UI]
```

## Stage notes

- **Dataset → validation:** `ml/data.py` verifies the schema, numeric types, missing values,
  duplicates, conflicting labels and physical limits. The SHA-256 fingerprint is stored.
- **Splitting:** exact duplicates are removed first; `random_state=42` stratified splits are
  saved to `data/splits.csv` (train 1,320 / validation 440 / test 440 for this CSV).
- **Preprocessing:** `SimpleImputer(median)`, optional `StandardScaler` and safe ratio features
  live inside scikit-learn `Pipeline` objects. The label never enters `X`.
- **Model comparison and tuning:** all candidates use the same five stratified folds from the
  training partition only. GridSearchCV optimises macro F1.
- **Calibration:** `CalibratedClassifierCV(method="sigmoid", cv=3)` refits preprocessing inside
  each inner fold. Validation Brier score decides whether calibrated probabilities are used.
- **Support:** a `StandardScaler` + `NearestNeighbors` detector is fitted only on training rows.
  Thresholds come from leave-one-out distances and are assessed on validation data.
- **Abstention:** probability, top-two margin, support distance, neighbour conflict and
  perturbation stability are combined by an interpretable rule set chosen on validation.
- **Saved artifacts:** one trusted joblib bundle holds the complete pipeline, class order,
  feature order, support detector, thresholds, metadata and training rows. JSON artifacts are
  generated alongside it. A before/after save prediction check must pass.
- **Offline geography:** `scripts/build_geo_data.py` downloads MIT-licensed postal PIN/block data
  and DES/UPAG district-season crop area, joins them by normalized state + district name to obtain
  the true district LGD code, and writes compact JSON under `data/geo/`. The UPAG `district_code`
  is a different numbering system and is not used as the API key. Every postal place remains
  searchable; 652 UPAG districts have crop rows and the rest report missing crop data. The API
  never downloads or generates these files at runtime.
- **Location branch:** `/api/location/search` resolves a six-digit PIN or place text to district
  candidates and marks ambiguous matches. `/api/location/crops` averages recent reported hectares
  and returns the top six crops per district-season as **Commonly grown here**, with source,
  area/share reason and an explicit not-a-model-prediction note.
- **Weather branch:** `/api/location/weather` geocodes the district and fetches three daily
  precipitation values plus current temperature/humidity from keyless Open-Meteo. Results are
  cached for 30 minutes and carry publisher, URL, licence and observation date. Weather is for
  fertilizer timing only; it is never put into the classifier's undocumented rainfall field.
- **Fertilizer branch:** `/api/fertilizer-guidance` reads a curated, source-cited JSON rule set.
  Soil N/P/K must be explicitly `kg/ha`; model nutrient-scale values are not accepted. Rates are
  emitted only for covered crop/region keys with complete inputs; otherwise the response lists
  exact next steps and withholds the rate.
- **API:** no route trains models. `/health` reports whether the artifact is present; missing model,
  geo/guidance or weather data produce a specific 503. Eleven application routes plus FastAPI
  documentation routes are exposed.
- **Frontend:** every number comes from an API response, the saved dataset profile or a formula
  documented in the UI. There are no mock predictions, hardcoded importance values or invented
  accuracy figures. The `I18nProvider` translates UI strings and backend/source-provided dynamic
  prose; six dictionaries fall back to English and persist the selected language in local storage
  without clearing entered values.
- **Global vs. local explanation:** global importance is the saved repeated permutation ranking
  from the validation partition. A local explanation is computed separately from real finite
  perturbations of one input row; no SHAP values or per-feature credit are claimed.
- **Robustness:** one consolidated endpoint runs bounded perturbations, per-feature sensitivity,
  observed training-range boundary cases, and missing/invalid validation cases. Retention is a
  hypothetical sensitivity measure, never new ground truth or an accuracy estimate.

## Decision loop

```text
seven validated inputs
  → physical validation (422 on impossible/missing/non-numeric values)
  → calibrated model probabilities
  → training-only support detector
  → bounded stability simulations
  → validation-selected gate combination
  → recommendation / caution / abstain
  → frontend confidence gate before any probability is displayed
```

A physically valid but out-of-distribution input is accepted and evaluated by the support detector;
it is never silently clipped into the training range. Abstention withholds the crop name and
confidence, and labels ranked outputs as untrusted model signals.

```text
PIN / village / town / district
  → offline postal lookup → unique or ambiguous district candidates
  → season selection → DES/UPAG area summary
  → "Commonly grown here" crop list (not a prediction)

crop + stage + location + kg/ha soil test + weather timing
  → TNAU/ICAR cited rules
  → nutrient ratings, timing and source list
  → rate only if crop/region/units/inputs are supported, else next steps
```

## Removed surfaces

The following are intentionally absent from both the router and API: saved-field pages and
exports, comparison workspace, browser notebook, printable report, guided-demo page, target search,
evidence panel, measurement-range ranking, market/prices, profit advice, EDA/figure endpoints and
the older `/api/robustness` and `/api/scenarios` endpoints. Location and fertilizer tools are now
implemented as the documented `/location` and `/fertilizer` surfaces, replacing their earlier
removed status. Training code still writes analysis artifacts to `reports/`; those files are not
user-facing application pages.
