# Dataset documentation

## Source

- Name: Crop Recommendation Dataset
- Author: Atharva Ingle
- Kaggle: https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset
- License stated on the dataset card: Apache 2.0
- Dataset card context: built by augmenting datasets of rainfall, climate and fertilizer data available for India.

The dataset supplies **historical crop labels**, not measured yield, economic return, or
field-trial suitability for a particular farm.

## Observed file

- Local file used: `data/Crop_recommendation.csv` (copied unchanged from the workspace CSV).
- SHA-256: `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e`
- Rows: 2,200
- Columns: `N, P, K, temperature, humidity, ph, rainfall, label`
- Classes: 22 crop labels, each with 100 rows.
- Missing values: 0
- Exact duplicate rows: 0
- Identical feature rows with conflicting labels: 0
- Observed ranges (measured, not recommended farming ranges):
  - N: 0–140 (dataset nutrient scale)
  - P: 5–145 (dataset nutrient scale)
  - K: 5–205 (dataset nutrient scale)
  - temperature: 8.83–43.68 °C
  - humidity: 14.26–99.98 %
  - ph: 3.50–9.94
  - rainfall: 20.21–298.56 mm

## Units and caveats

The source data card documents N, P and K as *ratios of nutrient content in soil*; it does
not specify mg/kg or kg/ha, so this project uses "dataset nutrient scale". Temperature is
°C, humidity is relative humidity %, pH is soil pH, and rainfall is mm. The data card does
**not** state whether rainfall is daily, monthly or annual, so the app deliberately does not
attach a time period.

If the CSV is missing, place it at `data/Crop_recommendation.csv` or set the
`AGRISENSE_DATASET` environment variable to its absolute path. The project never generates
synthetic observations as a substitute.

Full measured profile: `reports/dataset_profile.json`.
