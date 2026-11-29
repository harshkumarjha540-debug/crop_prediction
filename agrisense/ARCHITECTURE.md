# Architecture and data flow

```mermaid
flowchart LR
    A[Dataset CSV] --> B[Schema + quality validation]
    B --> C[Reproducible 60/20/20 stratified splitting]
    C --> D[Leakage-safe pipelines: impute, scale, optional ratios]
    D --> E[7-model cross-validation comparison]
    E --> F[GridSearchCV on training folds]
    F --> G[Sigmoid calibration assessed on validation]
    G --> H[Validation metrics + threshold selection]
    H --> I[Repeated permutation importance]
    I --> J[Frozen joblib bundle + JSON metadata/reports]
    J --> K[FastAPI read-only inference service]
    K --> L[React dashboard]
    L --> M[Robustness lab and support checks]
    M --> K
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
  feature order, support detector, thresholds, metadata and training rows. JSON reports are
  generated alongside it. A before/after save prediction check must pass.
- **API:** no route trains models. `/health` reports whether the artifact is present; missing
  artifacts produce a clear 503 message with the training command.
- **Dashboard:** every chart uses API data. The frontend has no mock predictions and no hardcoded
  model accuracy or feature ranking.
- **Robustness feedback:** the dashboard calls `/api/robustness` and `/api/scenarios`; results are
  hypothetical sensitivity measurements, never new ground truth.

## Model-support loop

```
input → physical validation → model probability → support detector → stability simulation
      → gate combination → recommendation / caution / abstain → explanation
```

A physically invalid input is rejected with HTTP 422. A physically valid but out-of-distribution
input is accepted and evaluated by the support detector; it is never silently clipped into the
training range.
