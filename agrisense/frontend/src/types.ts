export type FeatureKey = 'N' | 'P' | 'K' | 'temperature' | 'humidity' | 'ph' | 'rainfall';

export type FeatureValues = Record<FeatureKey, number>;

export interface FeatureMeta {
  label: string;
  unit: string;
  description: string;
}

export interface DatasetFingerprint {
  path: string;
  bytes: number;
  sha256: string;
}

export interface Metadata {
  model_version: string;
  trained_at_utc: string;
  seed: number;
  feature_order: FeatureKey[];
  feature_meta: Record<FeatureKey, FeatureMeta>;
  physical_bounds: Record<string, [number | null, number | null]>;
  classes: string[];
  dataset: {
    source: Record<string, string>;
    fingerprint: DatasetFingerprint;
    profile: {
      dimensions: { rows: number; columns: number };
      class_distribution: Array<{ crop: string; count: number }>;
      feature_ranges: Record<string, [number, number]>;
      [key: string]: unknown;
    };
    cleaning_report: Record<string, unknown>;
  };
  split: { strategy: string; folds: number; counts: Record<string, number> };
  model_comparison: {
    results: Array<{
      model: string;
      feature_set: string;
      cv_f1_macro_mean: number;
      cv_f1_macro_std: number;
      cv_accuracy_mean: number;
      cv_accuracy_std: number;
      training_time_seconds: number;
      settings: string;
    }>;
    chosen: { model: string; cv_f1_macro_mean: number };
    engineered_feature_gain: number;
    keep_engineered_features: boolean;
  };
  model_selection: {
    selection: Record<string, unknown>;
    calibration: Record<string, unknown>;
    searches: Array<Record<string, unknown>>;
  };
  abstention_thresholds: Record<string, number>;
  support_detector: { k: number; threshold: number; method: string };
  robustness_config: Record<string, unknown>;
  package_versions: Record<string, string>;
  limitations: string[];
  example_input?: FeatureValues;
}

export interface MetricSet {
  samples: number;
  accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  top_3_accuracy: number;
  multiclass_log_loss: number;
  multiclass_brier: number;
  classification_report: Record<string, Record<string, number>>;
  confusion_matrix: { labels: string[]; matrix: number[][] };
}

export interface Metrics {
  cv_comparison: { best_model: string; best_cv_f1_macro: number; folds: number };
  validation: MetricSet;
  test: MetricSet;
  abstention_test: {
    total: number;
    recommendations_accepted: number;
    abstained: number;
    coverage: number;
    error_rate_among_accepted: number | null;
    status_counts: Record<string, number>;
    reason_code_counts: Record<string, number>;
    note: string;
  };
  calibration: Record<string, unknown>;
}

export interface ImportanceRow {
  feature: FeatureKey;
  label: string;
  importance_mean: number;
  importance_std: number;
}

export interface FeatureImportance {
  method: string;
  scoring: string;
  repeats: number;
  ranked_features: ImportanceRow[];
  interpretation: string;
}

export interface EdaPayload {
  dimensions: { rows: number; columns: number };
  columns: string[];
  missing_values: Record<string, number>;
  duplicate_rows: number;
  class_distribution: Array<{ crop: string; count: number }>;
  feature_summary: Record<string, Record<string, number>>;
  feature_ranges: Record<string, [number, number]>;
  histograms: Record<string, { edges: number[]; counts: number[] }>;
  correlation: { features: string[]; matrix: number[][] };
  boxplots_by_crop: Record<string, Record<string, Record<string, number>>>;
  relationships: Array<{ feature: string; by_crop: Array<{ crop: string; mean: number }> }>;
  observations: string[];
  assumptions: string[];
  interpretation_note: string;
}

export interface SupportResult {
  supported: boolean;
  distance: number;
  threshold: number;
  neighbors_within_threshold: number;
  neighbor_labels: string[];
  neighbor_agreement: number;
  neighbor_conflict: number;
  nearest_training_crop: string;
  out_of_range_features: string[];
}

export interface Candidate {
  crop: string;
  probability: number;
  rank: number;
  trusted: boolean;
  display_note: string | null;
}

export interface Stability {
  label_retention_fraction: number;
  crop_switch_fraction: number;
  simulations: number;
  method: string;
  interpretation: string;
}

export interface PredictionResponse {
  decision_status: 'recommendation_available' | 'caution' | 'abstain';
  recommended_crop: string | null;
  candidates: Candidate[];
  probabilities: Record<string, number>;
  top_two_margin: number;
  data_support: SupportResult;
  stability: Stability | null;
  warnings: string[];
  reason_codes: string[];
  model_version: string;
}

export interface PerturbationSetting {
  feature: FeatureKey;
  delta: number;
  mode: 'relative' | 'absolute';
}

export interface RobustnessSummary {
  base_predicted_crop: string;
  base_probability: number;
  n_samples: number;
  label_retention_fraction: number | null;
  crop_switch_fraction: number | null;
  most_frequent_alternative_crops: Array<[string, number]>;
  top_class_probability_distribution: Record<string, number | null>;
  unsupported_fraction: number | null;
  all_valid_perturbations: Record<string, number | null>;
  supported_perturbations: {
    count?: number;
    label_retention_fraction?: number;
    insufficient_support?: boolean;
    message?: string;
  };
}

export interface RobustnessResponse {
  method: string;
  n_simulations: number;
  seed: number;
  settings_applied: PerturbationSetting[];
  result: RobustnessSummary;
  disclaimer: string;
}

export interface ScenarioResult {
  scenario_key: string;
  title: string;
  hypothetical: boolean;
  exact_changes: Array<{ feature: string; delta: number; mode: string; display: string }>;
  predicted_crop: string;
  probability: number;
  supported: boolean;
  out_of_range_features: string[];
}

export interface ScenarioResponse {
  scenarios: ScenarioResult[];
  disclaimer: string;
}

export interface EvidenceExample {
  rank: number;
  training_row_index: number;
  crop: string;
  values: FeatureValues;
  scaled_distance: number;
  differences: Record<FeatureKey, { delta: number; absolute_delta: number; scaled_absolute_delta: number }>;
  matches_model_top_crop: boolean;
}

export interface EvidenceResponse {
  base_top_crop: string;
  base_top_probability: number;
  examples: EvidenceExample[];
  label_counts: Array<{ crop: string; count: number }>;
  neighbor_agreement: number;
  mixed_labels: boolean;
  support: SupportResult;
  explanation: string;
  distinction: string;
  dataset_source: Record<string, string | number>;
}

export interface TargetSearchResponse {
  status: 'found' | 'no_supported_result';
  target_crop: string;
  original: FeatureValues;
  proposed: FeatureValues | null;
  change: {
    changed_features: Array<{ feature: FeatureKey; original: number; proposed: number; delta: number; scaled_delta: number }>;
    changed_feature_count: number;
    scaled_distance: number;
    proposed_prediction?: { decision_status: string; target_probability: number; reason_codes: string[]; warnings: string[] };
  } | null;
  search: {
    evaluations: number;
    max_evaluations: number;
    method: string;
    seed: number;
    locked_features: FeatureKey[];
    training_bounds: Record<string, [number, number]>;
  };
  best_attempt: {
    top_crop: string;
    target_probability: number;
    supported: boolean;
    status: string;
    reason_codes: string[];
    warnings: string[];
  } | null;
  prediction: PredictionResponse | null;
  explanation: string;
  disclaimer: string;
}

export interface MeasurementRange {
  feature: FeatureKey;
  lower: number;
  upper: number;
}

export interface MeasurementEffect extends MeasurementRange {
  rank: number;
  n_samples: number;
  switch_fraction: number;
  retention_fraction: number;
  mean_top_probability_change: number;
  unsupported_fraction: number;
  supported_perturbations: {
    count?: number;
    label_retention_fraction?: number;
    insufficient_support?: boolean;
    message?: string;
  };
  most_frequent_alternative_crops: Array<[string, number]>;
}

export interface MeasurementCheckResponse {
  base_crop: string;
  base_probability: number;
  effects: MeasurementEffect[];
  total_evaluated_samples: number;
  explanation: string;
  disclaimer: string;
  settings: {
    ranges: Record<string, { lower: number; upper: number }>;
    n_simulations_per_measurement: number;
    total_evaluated_samples: number;
    seed: number;
    method: string;
    limits: string;
  };
}

export interface DemoExample {
  key: string;
  title: string;
  prompt: string;
  tooltip: string;
  features: FeatureValues;
  training_row_index: number;
  source_partition: string;
}

export interface DemoExamplesResponse {
  examples: DemoExample[];
  dataset_source: Record<string, string>;
  note: string;
}

export interface LocationResponse {
  pincode: string;
  state: string;
  district: string;
  source: string;
  note: string;
}

export interface MarketSupport {
  supported_states: string[];
  source: string;
  url: string;
  unit: string;
  note: string;
  location_source: string;
}

export type NutrientKey = 'N' | 'P' | 'K';
export type NutrientStatus = 'low' | 'high' | 'typical' | 'unavailable';

export interface NutrientComparison {
  nutrient: NutrientKey;
  label: string;
  value: number;
  crop_median: number;
  crop_p25: number;
  crop_p75: number;
  percentile: number;
  status: NutrientStatus;
  interpretation: string;
}

export interface FertilizerGuide {
  crop: string;
  source_crop_rows: number;
  nutrients: NutrientComparison[];
  emphasis: string;
  headline: string;
  advice: string[];
  caveats: string[];
  disclaimer: string;
  dataset_source?: Record<string, string | number>;
}

export interface MarketPrice {
  modal_price_inr_per_quintal: number | null;
  price_date: string | null;
  age_days: number | null;
  market_count: number;
  sample_count: number;
  district_filter_applied: boolean;
}

export interface CropAssumption {
  yield_qtl_per_acre: number;
  cost_per_acre: number;
}

export interface ProfitAdvisorRequest {
  features: FeatureValues;
  state: string;
  district?: string | null;
  pincode?: string | null;
  yield_qtl_per_acre: number;
  cost_per_acre: number;
  overrides?: Record<string, CropAssumption>;
}

export interface ProfitCandidate {
  crop: string;
  rank: number;
  model_probability: number;
  market_price: MarketPrice | null;
  yield_qtl_per_acre: number;
  cost_per_acre: number;
  gross_income_inr: number | null;
  gross_margin_inr: number | null;
  model_weighted_margin_inr: number | null;
  fertilizer_emphasis: string;
  note: string | null;
}

export interface ProfitAdvisorResponse {
  location: {
    state: string;
    district: string | null;
    pincode: string | null;
    source: string;
  };
  model_status: 'recommendation_available' | 'caution' | 'abstain';
  recommended: ProfitCandidate | null;
  candidates: ProfitCandidate[];
  fertilizer_guide: FertilizerGuide | null;
  price_source: {
    name: string;
    url: string;
    supported_states: string[];
    state: string;
    district_requested: string | null;
    latest_fetched_at: string | null;
    unpriced_crops: string[];
    stale_notice: string | null;
    unit: string;
  };
  explanation: string;
  disclaimer: string;
}
