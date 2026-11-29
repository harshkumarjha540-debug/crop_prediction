# 16-stage implementation checklist

| # | Required stage | Implementation files | Evidence / output |
|---|---|---|---|
| 1 | Problem definition | `README.md`, `PROJECT_REPORT.md` | Inputs, outputs, macro F1, probability caveats |
| 2 | Data collection | `ml/data.py`, `ml/config.py`, `data/DATASET.md` | `reports/dataset_profile.json`, SHA-256, source URL |
| 3 | Data preprocessing | `ml/data.py`, `ml/features.py` | `data/splits.csv`, `reports/split_summary.json`, cleaning report |
| 4 | Exploratory data analysis | `ml/eda.py`, `notebooks/EDA.ipynb` | `reports/eda.json`, `reports/figures/*.png`, EDA page |
| 5 | Feature engineering | `ml/features.py`, `ml/experiments.py` | Original vs engineered CV comparison in `reports/model_comparison.json` |
| 6 | Model selection | `ml/experiments.py` | `reports/model_comparison.json` (7 models, same folds, times, std) |
| 7 | Model training | `ml/train.py` | `reports/training_log.txt`, one documented command |
| 8 | Model evaluation | `ml/evaluate.py` | `reports/validation_metrics.json`, `reports/test_metrics.json` |
| 9 | Hyperparameter tuning | `ml/tuning.py` | `reports/tuning_and_calibration.json`, validation Brier |
| 10 | Model saving | `ml/train.py` | `models/inference_bundle.joblib`, `models/metadata.json`, `reports/save_consistency.json` |
| 11 | FastAPI backend | `backend/app/*` | `/docs`, `/health`, typed schemas, configurable CORS |
| 12 | Frontend | `frontend/src/pages/*`, `frontend/src/components/*` | Seven pages, real API state handling |
| 13 | Model integration | `frontend/src/api.ts`, `backend/app/inference.py` | Shared feature order from metadata, no mock predictions |
| 14 | Testing | `tests/*.py`, `frontend/src/*.test.ts*` | pytest + Vitest + production build results |
| 15 | Deployment | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `.env.example` | Health checks, single-origin nginx, Render steps in README |
| 16 | URL generation | README, final run report | Verified localhost URLs; public URL only after real deployment |

## Additional core requirements

| Requirement | Implementation | Evidence |
|---|---|---|
| Repeated permutation importance on validation | `ml/train.py` (`permutation_importance`) | `reports/feature_importance.json`, Feature Importance page |
| One-feature and joint perturbation | `ml/robustness.py` | `reports/robustness_report.json`, Robustness Lab page |
| Independent + neighborhood simulations | `ml/robustness.py` | Method comparison in robustness report |
| Data-support detector | `ml/support.py` | `reports/support_report.json` |
| Abstention policy | `ml/policy.py` | `reports/abstention_policy.json`, `reports/abstention_evaluation.json` |
| Scientific limitations | README, methodology page, report | Visible caveats in UI |
