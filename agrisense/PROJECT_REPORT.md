# AgriSense — Crop Suitability Under Changing Soil and Weather Conditions

## College project report

---

## Abstract

Crop recommendation from soil and weather measurements is a multiclass classification problem.
This project uses the Kaggle Crop Recommendation Dataset (2,200 labelled observations, 22 crops)
to compare seven classifiers under a reproducible, leakage-safe protocol. The selected model is
saved as a complete scikit-learn pipeline and served through a FastAPI backend to a React
dashboard. Beyond a predicted crop, the system reports ranked alternatives, model probabilities,
training-data support, perturbation stability and interpretable reasons for caution or abstention.
Repeated permutation importance explains which original inputs influence the fitted model, while
bounded one-feature and joint perturbation experiments measure hypothetical label retention. The
project explicitly distinguishes model behaviour from agronomic validation: the dataset contains
crop labels, not measured yield, profit or field-trial outcomes.

## 1. Problem statement

Given seven measurements — N, P, K, temperature, humidity, soil pH and rainfall — classify the
most suitable crop label according to historical dataset labels. The output must include a ranked
alternative list, model probability, an estimate of whether the input is supported by training
data, a stability assessment under small measurement changes and an explanation of uncertain
decisions. The system must abstain when evidence is insufficient.

The main evaluation metric is **macro F1**, with accuracy, macro precision/recall, per-class
reports, top-3 accuracy, multiclass log loss and Brier score as supporting metrics. This is a
classification study, not a yield model, climate forecast or proof of climate resilience.

## 2. Objectives

1. Verify the supplied CSV schema, quality and provenance without assuming online statistics.
2. Build reproducible stratified partitions and leakage-safe preprocessing pipelines.
3. Compare a dummy baseline, logistic regression, KNN, decision tree, random forest, SVC and
   Gaussian naive Bayes with identical cross-validation folds.
4. Tune promising models and assess probability calibration on validation data.
5. Quantify feature influence using repeated permutation importance on validation data.
6. Measure hypothetical sensitivity to one-feature and joint bounded perturbations.
7. Implement a training-only data-support detector and a validation-chosen abstention policy.
8. Serve the frozen model through a typed API and an interactive dashboard.
9. Add a clearly sourced decision-support layer for location, live price signals, farmer-entered economics and dataset-derived nutrient emphasis.

## 3. Dataset description

Source: [Crop Recommendation Dataset](https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset)
by Atharva Ingle (Apache 2.0 as stated on the dataset card). The card describes the data as built
by augmenting rainfall, climate and fertilizer datasets available for India.

Measured directly from the supplied file:

| Property | Observed value |
|---|---|
| Rows / columns | 2,200 / 8 |
| Classes | 22 crops, 100 rows each |
| Missing values | 0 |
| Exact duplicate rows | 0 |
| Conflicting labels for identical features | 0 |
| SHA-256 | `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e` |
| N, P, K ranges | 0–140, 5–145, 5–205 (dataset nutrient scale) |
| Temperature | 8.83–43.68 °C |
| Humidity | 14.26–99.98 % |
| Soil pH | 3.50–9.94 |
| Rainfall | 20.21–298.56 mm |

Units follow the source card. No mg/kg or kg/ha units are invented, and no rainfall time period
is claimed. These ranges describe this dataset; they are not proven optimal farming ranges.

## 4. Methodology

### 4.1 Validation and splitting

`ml/data.py` normalizes column names, checks numeric types, reports missing values, removes exact
duplicates and rows with conflicting labels for identical features, and checks physical limits.
Negative Celsius values are allowed; humidity and pH are bounded to their physical scales.
A stratified 60% / 20% / 20% split uses `random_state=42`, and row identifiers are saved to
`data/splits.csv`. The validation partition drives development decisions; the test partition is
evaluated once after the model and policies are frozen.

### 4.2 Leakage prevention

All learned preprocessing (`SimpleImputer`, `StandardScaler`, safe ratio transformer) is inside a
scikit-learn `Pipeline`. Cross-validation refits preprocessing per fold, sigmoid calibration refits
the pipeline inside its own training-only folds, and the support detector is fitted only on
training rows. The `label` column is never part of `X`.

### 4.3 Feature engineering

The baseline uses the seven original inputs. Optional nutrient ratios and a temperature–humidity
interaction are computed inside the pipeline with safe denominators. They are retained only if
mean cross-validation macro F1 improves by more than 0.001.

### 4.4 Model selection, tuning and calibration

Seven classifiers are compared with identical five-fold stratified CV on the training partition.
The top candidates are tuned by GridSearchCV for macro F1. Sigmoid calibration is fitted with
threefold CV inside the training partition; validation Brier score decides whether calibrated
probabilities are used.

### 4.5 Evaluation

Accuracy, macro precision/recall/F1, per-class reports, confusion matrices, top-3 accuracy,
multiclass log loss and multiclass Brier score are computed for validation and for the frozen
held-out test set. Calibration reliability is visualized from validation data.

### 4.6 Feature importance

Repeated permutation importance (10 repeats, macro F1) is computed on validation data through the
complete pipeline. Scores refer to the seven original columns and include standard deviations.
Correlated features can share or hide importance.

### 4.7 Support and abstention

A `StandardScaler` + 5-NN detector fitted on training rows measures multivariate distance in
scaled space. Thresholds are chosen from leave-one-out training distances and assessed using
validation data. The decision policy combines model probability, top-two margin, neighbour count,
neighbour label conflict, training-range checks and perturbation label retention. Severe evidence
produces `abstain`; softer warnings produce `caution`.

### 4.8 Robustness

One-feature-at-a-time sensitivity uses the illustrative presets (±5/10% nutrients and rainfall,
±1/2/3 °C, ±3/5/10 humidity points, ±0.1/0.2/0.3 pH, ±5/10/20% rainfall). Joint experiments use
independent bounded perturbations and a neighborhood-based method that moves toward nearby real
training rows to preserve feature relationships. Random seeds make simulations reproducible.
Physical limits are enforced, but values are **not** clipped into the training range.

### 4.9 Decision-support layer

A second, non-Model layer combines external market data with farmer-entered information. A six-digit
pincode is resolved to a state and postal district through the India Post pincode API. The backend
then queries the keyless Mandi Price API, which mirrors data.gov.in / AGMARKNET modal prices for five
states, for the eight crops with the highest classifier probability. For each crop:

`gross income = farmer-entered yield (qtl/acre) × live modal price (INR/qtl)`

`gross margin = gross income − farmer-entered cost (INR/acre)`

`model-weighted margin = gross margin × classifier probability`

Crops are ranked by model-weighted margin, and the classifier's abstention gate remains authoritative:
an abstaining input produces an exploratory shortlist, not a planting recommendation. The fertilizer
card compares the farmer's N/P/K with recorded training examples of the leading crop and reports a
nutrient emphasis. It deliberately omits fertilizer products, kg/ha doses and application schedules
because none of these exist in the supplied dataset. Live price and market count are presented as a
market signal, not measured demand, and price age is shown when the source data is stale.

## 5. Algorithms

1. `DummyClassifier(stratified)` — non-informative baseline.
2. Logistic Regression (L2, scaled inputs).
3. K-Nearest Neighbors (scaled inputs).
4. Decision Tree.
5. Random Forest.
6. Support Vector Classifier (RBF kernel, scaled inputs).
7. Gaussian Naive Bayes.
8. Sigmoid calibration (`CalibratedClassifierCV`) when it improves validation Brier score.
9. Scaled k-nearest-neighbour support detector and rule-based evidence fusion.

## 6. Experimental setup

- Language/runtime: Python 3.14.7, Node 24.21.0.
- Key libraries: numpy 2.5.5, pandas 3.1.1, scikit-learn 1.9.1, joblib 1.6.0, FastAPI 0.165.0,
  pydantic 2.14.4, matplotlib 3.11.2, pytest 9.2.0.
- Seeds: 42 for splitting, CV, estimators (where supported), permutation importance and
  simulation defaults.
- Training command: `python -m ml.train`.
- Reports: `reports/`, frozen artifacts: `models/`.

## 7. Results from actual execution

### 7.1 Model comparison (training cross-validation)

| Model | Mean CV macro F1 ± std | CV accuracy | Mean fit time |
|---|---|---|---|
| random_forest (engineered) | 0.9954 ± 0.0028 | 0.9955 | 2.97 s |
| random_forest (original) | 0.9954 ± 0.0028 | 0.9955 | 2.36 s |
| gaussian_naive_bayes (original) | 0.9939 ± 0.0039 | 0.9939 | 0.02 s |
| gaussian_naive_bayes (engineered) | 0.9917 ± 0.0028 | 0.9917 | 0.03 s |
| decision_tree (original) | 0.9856 ± 0.0109 | 0.9856 | 0.03 s |
| decision_tree (engineered) | 0.9833 ± 0.0078 | 0.9833 | 0.05 s |
| knn (original) | 0.9711 ± 0.0116 | 0.9712 | 0.02 s |
| svc (original) | 0.9710 ± 0.0111 | 0.9712 | 0.08 s |
| svc (engineered) | 0.9696 ± 0.0114 | 0.9697 | 0.11 s |
| logistic_regression (engineered) | 0.9652 ± 0.0067 | 0.9652 | 0.22 s |
| logistic_regression (original) | 0.9643 ± 0.0062 | 0.9644 | 0.16 s |
| knn (engineered) | 0.9575 ± 0.0101 | 0.9576 | 0.04 s |
| dummy_stratified (original) | 0.0486 ± 0.0114 | 0.0492 | 0.01 s |
| dummy_stratified (engineered) | 0.0486 ± 0.0114 | 0.0492 | 0.02 s |

Best original features: **random_forest** with macro F1 0.9954.
Engineered-feature gain: 0.0000; the workflow therefore kept only the seven original inputs.

### 7.2 Tuning and calibration

Best tuned model: **random_forest** (CV macro F1 0.9954).
Calibration chosen from validation: **sigmoid_calibrated**; validation Brier changed from 0.0269 to 0.0192.

### 7.3 Final measured metrics

| Metric | Validation | Frozen held-out test |
|---|---|---|
| Accuracy | 99.1% | 99.3% |
| Macro precision | 0.9919 | 0.9941 |
| Macro recall | 0.9909 | 0.9932 |
| Macro F1 | 0.9909 | 0.9931 |
| Top-3 accuracy | 100.0% | 100.0% |
| Multiclass log loss | 0.0838 | 0.0779 |
| Multiclass Brier | 0.0192 | 0.0150 |

Validation rows: 440; test rows: 440.
These results describe a random split of this dataset and do not establish performance on unseen farms, locations or future seasons.

### 7.4 Reproducibility evidence

Dataset fingerprint: `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e`.
Model version: agrisense-1.0.0, seed 42, split {'train': 1320, 'validation': 440, 'test': 440}.
The saved-bundle prediction consistency check passed (see `reports/save_consistency.json`).

## 8. Feature-importance interpretation

Method: repeated permutation importance on validation data (10 repeats) using macro F1 (10 repeats).

| Rank | Original feature | Mean drop in macro F1 | Std |
|---|---|---|---|
| 1 | Humidity (humidity) | 0.3720 | ±0.0134 |
| 2 | Potassium (K) | 0.2932 | ±0.0166 |
| 3 | Nitrogen (N) | 0.2552 | ±0.0144 |
| 4 | Phosphorus (P) | 0.2387 | ±0.0124 |
| 5 | Rainfall (rainfall) | 0.1333 | ±0.0086 |
| 6 | Temperature (temperature) | 0.0208 | ±0.0051 |
| 7 | Soil pH (ph) | 0.0109 | ±0.0043 |

A drop in validation macro F1 when one original input is shuffled. It describes this model's behaviour, not a causal agronomic effect. Correlated features can share or hide importance.
A high score means shuffling that column hurt this model's validation macro F1. It does not prove a causal effect on crop suitability, and correlated inputs can share or hide importance. The ranking is computed through the complete pipeline, so it remains interpretable in terms of the seven original columns.

## 9. Robustness findings

Base input: a real validation row nearest the training centre. Base predicted crop: **muskmelon** (probability 0.9478).

| Experiment | Label retention | Crop switch | Unsupported fraction |
|---|---|---|---|
| Independent bounded joint perturbations (500 samples) | 100.0% | 0.0% | 0.0% |
| Neighborhood-based joint perturbations (500 samples) | 100.0% | 0.0% | 0.0% |

Most frequent alternatives after independent perturbations: none.
Supported-subset results are reported separately; if no perturbed sample is supported, the report states insufficient support instead of a misleading retention percentage.
36 one-feature settings were evaluated. Lowest top-crop probability among those settings: 0.9104.
Scenario presets (warmer, reduced rainfall, higher humidity and combined warmer/drier) were applied with exact changes recorded in `reports/robustness_report.json`.

These are hypothetical sensitivity measurements. There are no new ground-truth labels for perturbed samples, so label retention must not be called accuracy, and the scenarios are not climate projections.

## 10. Abstention findings

On the frozen held-out test set, the policy accepted **421 / 440** cases (coverage 95.7%) and abstained on **19**.
Error rate among accepted cases: 0.5%. Status counts: {'recommendation_available': 421, 'caution': 0, 'abstain': 19}.
Triggered reason codes: AMBIGUOUS_TOP_TWO: 1, LOW_DATA_SUPPORT: 3, UNSTABLE_UNDER_PERTURBATION: 15.

The thresholds were chosen on validation data only ({'min_probability': 0.3, 'min_margin': 0.05, 'min_neighbors': 2, 'max_neighbor_conflict': 0.7, 'min_stability': 0.6}). The coverage/error tradeoff is descriptive of this random split; it is not a guaranteed real-world risk level. Support is a diagnostic and does not guarantee correctness.

## 11. Location and profit decision support

The added advisor uses the same frozen classifier and three separate evidence sources: farmer-entered
measurements, a live wholesale modal price, and farmer-entered expected yield and cost. The five
supported states are Maharashtra, Uttar Pradesh, Punjab, Madhya Pradesh and Karnataka. A pincode
lookup is editable because a postal district is only an approximation of the farming location.
External calls are cached for 30 minutes and labelled with their price date; an unreachable service
returns a visible backend error instead of a fabricated quote.

The result separates gross margin from model-weighted margin. The first is the farmer's arithmetic;
the second adds the classifier probability only as a preference weight. Model probability is never
presented as a yield, survival or profit probability. When the classifier abstains, the crop gate
suppresses the recommendation even if a live price was found. The fertilizer card is conditional on
the leading crop and states that product, kg/ha and timing must come from a current soil test and a
local extension officer or agronomist.

## 12. Limitations

- The dataset supplies crop labels, not measured yield, economic return or field-trial suitability.
- It may not represent the user's farm, location, season or measurement process.
- Important variables are missing: irrigation, soil texture, cultivar, management, pests and economics.
- High confidence can still be wrong; stable predictions can still be wrong.
- Statistical support is a diagnostic, not agronomic validation, and does not guarantee correctness.
- Random-split performance does not establish performance on unseen farms or future seasons.
- Perturbation scenarios are hypothetical sensitivity tests, not climate projections.
- Live mandi coverage is limited to five states, is wholesale rather than farm-gate, and is not a measured demand forecast.
- Farmer-entered yield and cost are assumptions; the application does not verify them.
- The nutrient focus compares dataset-scale N/P/K values, not laboratory soil-test units, and contains no dose or schedule.

## 13. Future scope

- Collect geographically and temporally representative field data with recorded outcomes.
- Add soil texture, irrigation and management variables after verifying their measurement scales.
- Validate calibrated probabilities and abstention thresholds with agronomists.
- Compare conformal prediction or out-of-distribution detectors on truly external field data.
- Add a mobile-friendly field data-entry mode after confirming live sensor units match the dataset.

## 14. Conclusion

AgriSense demonstrates an end-to-end, reproducible ML application: verified data, fair model
comparison, calibration, explanation, robustness testing, abstention, API and dashboard. The added
location and profit advisor combines live market data with farmer-entered economics while keeping
the classifier's abstention gate and refusing to invent agronomic prescriptions. Its most important
design choice is honesty: when evidence is weak, the system withholds a confident crop
recommendation and explains why.

## 15. References

1. Atharva Ingle, *Crop Recommendation Dataset*, Kaggle. https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset
2. Scikit-learn Developers, *Documentation* (Pipelines, Cross-validation, Calibration, Permutation importance). https://scikit-learn.org/stable/
3. FastAPI Developers, *Documentation*. https://fastapi.tiangolo.com/
4. React Team, *React Documentation*; Vite Team, *Vite Documentation*; Tailwind CSS and Recharts documentation.
5. Render Documentation, *Docker on Render*, *Web Services*, *Static Sites* (checked 2026-11-20).
6. Mandi Price API, *Open Ag-Data / AGMARKNET mirror*, https://mandi-api.onrender.com/v1 (checked 2026-11-27).
7. India Post, *Pincode API*, https://api.postalpincode.in/ (checked 2026-11-27).
