"""Stage 7/10: single reproducible training workflow.

Run from the repository root:
    python -m ml.train

The final test partition is evaluated only after model, calibration, support
threshold and abstention thresholds are frozen.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.inspection import permutation_importance

from . import eda, evaluate
from .config import (
    BUNDLE_FILENAME,
    CV_FOLDS,
    DATASET_SOURCE,
    DEFAULT_DECISION_STABILITY_SIMULATIONS,
    FEATURES,
    FEATURE_META,
    MAX_N_SIMULATIONS,
    MODEL_VERSION,
    MODELS_DIR,
    PERTURBATION_PRESETS,
    PHYSICAL_BOUNDS,
    REPORTS_DIR,
    SEED,
    TARGET,
    ensure_dirs,
)
from .data import load_dataset, make_partitions, profile_dataset, save_partition_evidence
from .experiments import SCALED_MODELS, compare_models, make_cv
from .policy import apply_policy, choose_thresholds
from .robustness import (
    neighborhood_samples,
    one_feature_sensitivity,
    save_robustness_report,
    scenario_results,
    stability_fractions_batch,
    summarize_perturbations,
    training_scales,
)
from .support import SupportDetector
from .tuning import tune_and_calibrate
from .utils import get_logger, write_json


def _row_dicts(frame: pd.DataFrame) -> list[dict[str, float]]:
    return frame[FEATURES].astype(float).to_dict(orient="records")


def _version_map() -> dict[str, str]:
    versions = {}
    for name in ("numpy", "pandas", "scikit-learn", "joblib", "fastapi", "pydantic", "matplotlib"):
        try:
            module = __import__(name)
            versions[name] = getattr(module, "__version__", "unknown")
        except Exception:
            versions[name] = "not installed"
    import sys

    versions["python"] = sys.version.split()[0]
    return versions


def main(dataset_path: str | None = None) -> None:
    ensure_dirs()
    logger = get_logger("agrisense.training", REPORTS_DIR / "training_log.txt")
    logger.info("Starting AgriSense training workflow (seed=%s)", SEED)

    bundle = load_dataset(dataset_path)
    source_df = pd.read_csv(bundle.path)
    profile = profile_dataset(source_df)
    fingerprint = bundle.report["fingerprint"]
    write_json(
        "reports/dataset_profile.json",
        {
            "source": DATASET_SOURCE,
            "fingerprint": fingerprint,
            "profile": profile,
            "cleaning_report": bundle.report,
        },
    )
    logger.info(
        "Dataset: %s rows, %s classes, sha256=%s",
        profile["dimensions"]["rows"],
        len(profile["class_distribution"]),
        fingerprint["sha256"],
    )

    eda.build_and_save(source_df, fingerprint)
    logger.info("EDA payload and figures saved")

    train_df, val_df, test_df, split_records = make_partitions(bundle.clean)
    save_partition_evidence(split_records)
    logger.info(
        "Stratified split: train=%d validation=%d test=%d",
        len(train_df),
        len(val_df),
        len(test_df),
    )

    X_train, y_train = train_df[FEATURES].astype(float), train_df[TARGET]
    X_val, y_val = val_df[FEATURES].astype(float), val_df[TARGET]
    X_test, y_test = test_df[FEATURES].astype(float), test_df[TARGET]

    comparison = compare_models(X_train, y_train)
    logger.info(
        "Model comparison complete. Best original=%s (%.4f), engineered gain=%.4f",
        comparison["best_original"]["model"],
        comparison["best_original"]["cv_f1_macro_mean"],
        comparison["engineered_feature_gain"],
    )

    tuned = tune_and_calibrate(X_train, y_train, X_val, y_val, comparison, SCALED_MODELS)
    model = tuned["model"]
    classes = [str(c) for c in tuned["classes"]]
    logger.info(
        "Tuning selected %s; calibration choice=%s",
        tuned["report"]["selection"]["best_model"],
        tuned["report"]["calibration"]["chosen"],
    )

    scales = training_scales(X_train)
    support = SupportDetector().fit(X_train, y_train)

    val_proba = np.asarray(model.predict_proba(X_val))
    val_pred = np.asarray([classes[i] for i in np.argmax(val_proba, axis=1)])
    baseline_error = float((val_pred != np.asarray(y_val)).mean())
    support.choose_threshold(X_val, y_val, val_pred, baseline_error)

    val_support_rows = support.assess(X_val)["rows"]
    val_rows = _row_dicts(X_val)
    val_stabilities = stability_fractions_batch(
        val_rows,
        model,
        classes,
        scales,
        DEFAULT_DECISION_STABILITY_SIMULATIONS,
        SEED,
    )
    policy_report = choose_thresholds(val_proba, classes, np.asarray(y_val), val_support_rows, val_stabilities)
    thresholds = policy_report["chosen_thresholds"]
    logger.info("Abstention thresholds frozen from validation: %s", thresholds)

    validation_metrics = evaluate.evaluate_predictions(y_val, val_pred, val_proba, classes)
    evaluate.save_evaluation("validation", validation_metrics)

    importance = permutation_importance(
        model,
        X_val,
        y_val,
        scoring="f1_macro",
        n_repeats=10,
        random_state=SEED,
        n_jobs=1,
    )
    importance_rows = sorted(
        [
            {
                "feature": feature,
                "label": FEATURE_META[feature]["label"],
                "importance_mean": float(importance.importances_mean[i]),
                "importance_std": float(importance.importances_std[i]),
            }
            for i, feature in enumerate(FEATURES)
        ],
        key=lambda row: row["importance_mean"],
        reverse=True,
    )
    importance_payload = {
        "method": "repeated permutation importance on validation data (10 repeats)",
        "scoring": "macro F1",
        "pipeline_level": True,
        "repeats": 10,
        "ranked_features": importance_rows,
        "interpretation": (
            "A drop in validation macro F1 when one original input is shuffled. "
            "It describes this model's behaviour, not a causal agronomic effect. "
            "Correlated features can share or hide importance."
        ),
    }
    write_json("reports/feature_importance.json", importance_payload)

    # Representative validation row: the one closest to the training centre.
    support_distances = np.array([row["distance"] for row in val_support_rows])
    representative_index = int(np.argmin(support_distances))
    base_row = _row_dicts(X_val)[representative_index]
    sensitivity = []
    for feature in FEATURES:
        sensitivity.extend(
            one_feature_sensitivity(base_row, feature, model, support, classes, scales)
        )
    independent_settings = [
        {"feature": feature, **setting}
        for feature, settings in PERTURBATION_PRESETS.items()
        for setting in settings
    ]
    # Independent bounded samples using all preset deltas for every feature.
    from .robustness import independent_samples

    independent_samples_list = independent_samples(
        base_row, independent_settings, 500, SEED, scales
    )
    joint_independent = summarize_perturbations(
        base_row, independent_samples_list, model, support, classes
    )
    neighborhood = summarize_perturbations(
        base_row,
        neighborhood_samples(base_row, X_train, support, 500, SEED + 1, scales),
        model,
        support,
        classes,
    )
    scenarios = scenario_results(base_row, model, support, classes, scales)
    robustness_payload = {
        "base_input": base_row,
        "base_source": "validation row nearest the training centre (real dataset row)",
        "simulation_methods": {
            "independent": (
                "Each selected measurement is perturbed independently within "
                "bounded ± settings; this can create off-manifold combinations."
            ),
            "neighborhood": (
                "Perturbations follow directions toward nearby observed "
                "training rows, preserving feature relationships better."
            ),
        },
        "disclaimer": (
            "Hypothetical sensitivity experiments only. No new ground-truth "
            "labels exist for perturbed samples, so label retention is not accuracy."
        ),
        "one_feature_sensitivity": sensitivity,
        "joint_independent": joint_independent,
        "joint_neighborhood": neighborhood,
        "scenarios": scenarios,
        "preset_settings": PERTURBATION_PRESETS,
    }
    save_robustness_report(robustness_payload)
    logger.info("Robustness experiments complete")

    # Prediction consistency before and after saving.
    consistency_rows = X_val.head(5)
    before_proba = np.asarray(model.predict_proba(consistency_rows))
    before_pred = np.asarray(model.predict(consistency_rows))
    trained_at = datetime.now(timezone.utc).isoformat()
    metadata = {
        "model_version": MODEL_VERSION,
        "trained_at_utc": trained_at,
        "seed": SEED,
        "example_input": {
            feature: float(train_df.iloc[0][feature]) for feature in FEATURES
        },
        "feature_order": FEATURES,
        "feature_meta": FEATURE_META,
        "physical_bounds": PHYSICAL_BOUNDS,
        "classes": classes,
        "dataset": {
            "source": DATASET_SOURCE,
            "fingerprint": fingerprint,
            "profile": profile,
            "cleaning_report": bundle.report,
        },
        "split": {
            "strategy": "stratified 60/20/20, random_state=42",
            "folds": CV_FOLDS,
            "counts": {"train": len(X_train), "validation": len(X_val), "test": len(X_test)},
        },
        "model_selection": tuned["report"],
        "model_comparison": comparison,
        "abstention_thresholds": thresholds,
        "abstention_note": (
            "Empirical validation-derived gates; not agronomic limits or risk guarantees."
        ),
        "support_detector": {
            "k": support.k,
            "threshold": support.threshold,
            "method": "scaled k-NN distance learned on training rows only",
        },
        "robustness_config": {
            "default_simulations": 500,
            "max_simulations": MAX_N_SIMULATIONS,
            "decision_stability_simulations": DEFAULT_DECISION_STABILITY_SIMULATIONS,
            "presets": PERTURBATION_PRESETS,
        },
        "package_versions": _version_map(),
        "limitations": [
            "Dataset supplies crop labels, not yield, profit or field-trial outcomes.",
            "Random-split performance does not establish performance on unseen farms, locations or future seasons.",
            "High or stable model probability can still be wrong.",
            "Statistical support is a diagnostic, not agronomic validation.",
        ],
    }

    bundle_payload = {
        "model": model,
        "support_detector": support,
        "classes": np.array(classes),
        "feature_order": FEATURES,
        "feature_meta": FEATURE_META,
        "metadata": metadata,
        "policy_thresholds": thresholds,
        "training_scales": scales,
        "training_rows": X_train[FEATURES].astype(float).to_dict(orient="records"),
        "version": MODEL_VERSION,
    }
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    bundle_path = MODELS_DIR / BUNDLE_FILENAME
    joblib.dump(bundle_payload, bundle_path)
    reloaded = joblib.load(bundle_path)
    after_proba = np.asarray(reloaded["model"].predict_proba(consistency_rows))
    after_pred = np.asarray(reloaded["model"].predict(consistency_rows))
    if not (
        np.allclose(before_proba, after_proba, rtol=0, atol=1e-12)
        and np.array_equal(before_pred, after_pred)
    ):
        raise RuntimeError("Saved model prediction consistency check failed.")
    write_json(
        "reports/save_consistency.json",
        {
            "passed": True,
            "rows_checked": int(len(consistency_rows)),
            "max_probability_difference": float(np.abs(before_proba - after_proba).max()),
            "labels_identical": bool(np.array_equal(before_pred, after_pred)),
        },
    )
    logger.info("Saved bundle at %s; consistency check passed", bundle_path)

    # FROZEN SYSTEM: test partition touched only after all choices are saved.
    test_proba = np.asarray(model.predict_proba(X_test))
    test_pred = np.asarray([classes[i] for i in np.argmax(test_proba, axis=1)])
    test_metrics = evaluate.evaluate_predictions(y_test, test_pred, test_proba, classes)
    evaluate.save_evaluation("test", test_metrics)

    test_stabilities = stability_fractions_batch(
        _row_dicts(X_test),
        model,
        classes,
        scales,
        DEFAULT_DECISION_STABILITY_SIMULATIONS,
        SEED + 10000,
    )
    test_support_rows = support.assess(X_test)["rows"]
    decisions = [
        apply_policy(p, classes, s, float(st), thresholds)
        for p, s, st in zip(test_proba, test_support_rows, test_stabilities)
    ]
    accepted = np.array([d["status"] != "abstain" for d in decisions])
    accepted_truth = np.asarray(y_test)[accepted]
    accepted_model_top = np.array(
        [d["model_top_crop"] for d, flag in zip(decisions, accepted) if flag]
    )
    abstention_evaluation = {
        "partition": "final held-out test (evaluated after policies were frozen)",
        "total": int(len(decisions)),
        "recommendations_accepted": int(accepted.sum()),
        "abstained": int((~accepted).sum()),
        "coverage": float(accepted.mean()),
        "error_rate_among_accepted": (
            float((accepted_truth != accepted_model_top).mean()) if accepted.any() else None
        ),
        "status_counts": {
            status: int(sum(d["status"] == status for d in decisions))
            for status in ("recommendation_available", "caution", "abstain")
        },
        "reason_code_counts": {
            code: int(sum(code in d["reason_codes"] for d in decisions))
            for code in sorted({code for d in decisions for code in d["reason_codes"]})
        },
        "note": (
            "Coverage/error tradeoff is descriptive of this random split; it is "
            "not a guaranteed real-world risk level."
        ),
    }
    write_json("reports/abstention_evaluation.json", abstention_evaluation)

    metrics = {
        "cv_comparison": {
            "best_model": comparison["chosen"]["model"],
            "best_cv_f1_macro": comparison["chosen"]["cv_f1_macro_mean"],
            "folds": CV_FOLDS,
        },
        "validation": validation_metrics,
        "test": test_metrics,
        "abstention_test": abstention_evaluation,
        "calibration": tuned["report"]["calibration"],
    }
    write_json("models/metrics.json", metrics)
    write_json("models/feature_importance.json", importance_payload)
    write_json("models/metadata.json", metadata)
    logger.info("Validation macro F1=%.4f, test macro F1=%.4f", validation_metrics["macro_f1"], test_metrics["macro_f1"])
    logger.info("Training workflow finished successfully")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Train the frozen AgriSense inference bundle")
    parser.add_argument("--dataset", default=None, help="Optional path to the Kaggle CSV")
    args = parser.parse_args()
    main(args.dataset)
