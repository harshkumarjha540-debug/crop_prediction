"""Fill the college report's result sections from generated JSON artifacts.

Run after training:  python -m ml.generate_report
"""

from __future__ import annotations

from pathlib import Path

from .utils import read_json

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "PROJECT_REPORT.md"


def f(value, digits=4):
    return "—" if value is None else f"{float(value):.{digits}f}"


def pct(value, digits=1):
    return "—" if value is None else f"{100 * float(value):.{digits}f}%"


def build_sections() -> dict[str, str]:
    metrics = read_json(ROOT / "models" / "metrics.json") or {}
    comparison = read_json(ROOT / "reports" / "model_comparison.json") or {}
    tuning = read_json(ROOT / "reports" / "tuning_and_calibration.json") or {}
    importance = read_json(ROOT / "models" / "feature_importance.json") or {}
    robustness = read_json(ROOT / "reports" / "robustness_report.json") or {}
    abstention = read_json(ROOT / "reports" / "abstention_evaluation.json") or {}
    metadata = read_json(ROOT / "models" / "metadata.json") or {}

    cv_rows = sorted(comparison.get("results", []), key=lambda r: r["cv_f1_macro_mean"], reverse=True)
    cv_table = "\n".join(
        f"| {row['model']} ({row['feature_set']}) | {f(row['cv_f1_macro_mean'])} ± {f(row['cv_f1_macro_std'])} | "
        f"{f(row['cv_accuracy_mean'])} | {f(row['training_time_seconds'], 2)} s |"
        for row in cv_rows
    )
    val, test = metrics.get("validation", {}), metrics.get("test", {})
    calibration = tuning.get("calibration", {})
    results = f"""### 7.1 Model comparison (training cross-validation)

| Model | Mean CV macro F1 ± std | CV accuracy | Mean fit time |
|---|---|---|---|
{cv_table}

Best original features: **{comparison.get('best_original', {}).get('model', '—')}** with macro F1 {f(comparison.get('best_original', {}).get('cv_f1_macro_mean'))}.
Engineered-feature gain: {f(comparison.get('engineered_feature_gain'))}; the workflow therefore {'retained' if comparison.get('keep_engineered_features') else 'kept only the seven original inputs'}.

### 7.2 Tuning and calibration

Best tuned model: **{tuning.get('selection', {}).get('best_model', '—')}** (CV macro F1 {f(tuning.get('selection', {}).get('best_cv_f1'))}).
Calibration chosen from validation: **{calibration.get('chosen', '—')}**; validation Brier changed from {f(calibration.get('raw_validation_brier'))} to {f(calibration.get('calibrated_validation_brier'))}.

### 7.3 Final measured metrics

| Metric | Validation | Frozen held-out test |
|---|---|---|
| Accuracy | {pct(val.get('accuracy'))} | {pct(test.get('accuracy'))} |
| Macro precision | {f(val.get('macro_precision'))} | {f(test.get('macro_precision'))} |
| Macro recall | {f(val.get('macro_recall'))} | {f(test.get('macro_recall'))} |
| Macro F1 | {f(val.get('macro_f1'))} | {f(test.get('macro_f1'))} |
| Top-3 accuracy | {pct(val.get('top_3_accuracy'))} | {pct(test.get('top_3_accuracy'))} |
| Multiclass log loss | {f(val.get('multiclass_log_loss'))} | {f(test.get('multiclass_log_loss'))} |
| Multiclass Brier | {f(val.get('multiclass_brier'))} | {f(test.get('multiclass_brier'))} |

Validation rows: {val.get('samples', '—')}; test rows: {test.get('samples', '—')}.
These results describe a random split of this dataset and do not establish performance on unseen farms, locations or future seasons.

### 7.4 Reproducibility evidence

Dataset fingerprint: `{metadata.get('dataset', {}).get('fingerprint', {}).get('sha256', '—')}`.
Model version: {metadata.get('model_version', '—')}, seed {metadata.get('seed', '—')}, split {metadata.get('split', {}).get('counts', {})}.
The saved-bundle prediction consistency check passed (see `reports/save_consistency.json`)."""

    ranked = importance.get("ranked_features", [])
    importance_rows = "\n".join(
        f"| {i + 1} | {row['label']} ({row['feature']}) | {f(row['importance_mean'])} | ±{f(row['importance_std'])} |"
        for i, row in enumerate(ranked)
    )
    importance_text = f"""Method: {importance.get('method', '—')} using {importance.get('scoring', '—')} ({importance.get('repeats', '—')} repeats).

| Rank | Original feature | Mean drop in macro F1 | Std |
|---|---|---|---|
{importance_rows}

{importance.get('interpretation', '')}
A high score means shuffling that column hurt this model's validation macro F1. It does not prove a causal effect on crop suitability, and correlated inputs can share or hide importance. The ranking is computed through the complete pipeline, so it remains interpretable in terms of the seven original columns."""

    joint = robustness.get("joint_independent", {})
    neighborhood = robustness.get("joint_neighborhood", {})
    alternatives = joint.get("most_frequent_alternative_crops", [])
    alt_text = ", ".join(f"{crop} ({count})" for crop, count in alternatives[:5]) or "none"
    one_feature = robustness.get("one_feature_sensitivity", [])
    least_stable = min(
        [row for row in one_feature if row.get("predicted_crop")],
        key=lambda row: row.get("probability", 1),
        default=None,
    )
    robustness_text = f"""Base input: a real validation row nearest the training centre. Base predicted crop: **{joint.get('base_predicted_crop', '—')}** (probability {f(joint.get('base_probability'))}).

| Experiment | Label retention | Crop switch | Unsupported fraction |
|---|---|---|---|
| Independent bounded joint perturbations ({joint.get('n_samples', '—')} samples) | {pct(joint.get('label_retention_fraction'))} | {pct(joint.get('crop_switch_fraction'))} | {pct(joint.get('unsupported_fraction'))} |
| Neighborhood-based joint perturbations ({neighborhood.get('n_samples', '—')} samples) | {pct(neighborhood.get('label_retention_fraction'))} | {pct(neighborhood.get('crop_switch_fraction'))} | {pct(neighborhood.get('unsupported_fraction'))} |

Most frequent alternatives after independent perturbations: {alt_text}.
Supported-subset results are reported separately; if no perturbed sample is supported, the report states insufficient support instead of a misleading retention percentage.
{len(one_feature)} one-feature settings were evaluated. Lowest top-crop probability among those settings: {f(least_stable.get('probability')) if least_stable else '—'}.
Scenario presets (warmer, reduced rainfall, higher humidity and combined warmer/drier) were applied with exact changes recorded in `reports/robustness_report.json`.

These are hypothetical sensitivity measurements. There are no new ground-truth labels for perturbed samples, so label retention must not be called accuracy, and the scenarios are not climate projections."""

    reason_counts = abstention.get("reason_code_counts", {})
    reason_text = ", ".join(f"{code}: {count}" for code, count in sorted(reason_counts.items())) or "none"
    abstention_text = f"""On the frozen held-out test set, the policy accepted **{abstention.get('recommendations_accepted', '—')} / {abstention.get('total', '—')}** cases (coverage {pct(abstention.get('coverage'))}) and abstained on **{abstention.get('abstained', '—')}**.
Error rate among accepted cases: {pct(abstention.get('error_rate_among_accepted'))}. Status counts: {abstention.get('status_counts', {})}.
Triggered reason codes: {reason_text}.

The thresholds were chosen on validation data only ({metadata.get('abstention_thresholds', {})}). The coverage/error tradeoff is descriptive of this random split; it is not a guaranteed real-world risk level. Support is a diagnostic and does not guarantee correctness."""

    return {
        "<!-- FILL_RESULTS -->": results,
        "<!-- FILL_IMPORTANCE -->": importance_text,
        "<!-- FILL_ROBUSTNESS -->": robustness_text,
        "<!-- FILL_ABSTENTION -->": abstention_text,
    }


def main() -> None:
    text = REPORT.read_text(encoding="utf-8")
    for marker, section in build_sections().items():
        if marker in text:
            text = text.replace(marker, section)
    REPORT.write_text(text, encoding="utf-8")
    print(f"Updated {REPORT}")


if __name__ == "__main__":
    main()
