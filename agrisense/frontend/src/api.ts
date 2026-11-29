import type {
  DemoExamplesResponse,
  EdaPayload,
  EvidenceResponse,
  FeatureImportance,
  FeatureValues,
  FertilizerGuide,
  LocationResponse,
  MarketSupport,
  MeasurementCheckResponse,
  MeasurementRange,
  Metadata,
  Metrics,
  PredictionResponse,
  ProfitAdvisorRequest,
  ProfitAdvisorResponse,
  RobustnessResponse,
  ScenarioResponse,
  TargetSearchResponse,
} from './types';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const figureUrl = (filename: string) => `${API_BASE_URL}/api/figure/${filename}`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    if (!response.ok) {
      let detail = `Request failed with status ${response.status}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body.detail) detail = body.detail;
      } catch {
        // Response body is not JSON; keep the status-based message.
      }
      throw new ApiError(response.status, detail);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) {
      throw new ApiError(0, 'The backend did not respond in time. Check that FastAPI is running.');
    }
    throw new ApiError(0, error instanceof Error ? error.message : 'Network error');
  } finally {
    clearTimeout(timeout);
  }
}

export const api = {
  metadata: () => request<Metadata>('/api/metadata'),
  metrics: () => request<Metrics>('/api/metrics'),
  importance: () => request<FeatureImportance>('/api/feature-importance'),
  eda: () => request<EdaPayload>('/api/eda'),
  predict: (
    features: FeatureValues,
    includeStability = true,
    stabilitySimulations = 32,
  ) =>
    request<PredictionResponse>('/api/predict', {
      method: 'POST',
      body: JSON.stringify({ features, include_stability: includeStability, stability_simulations: stabilitySimulations }),
    }),
  robustness: (
    features: FeatureValues,
    settings: Array<{ feature: string; delta: number; mode: string }>,
    nSimulations: number,
    seed: number,
    method: 'independent' | 'neighborhood',
  ) =>
    request<RobustnessResponse>('/api/robustness', {
      method: 'POST',
      body: JSON.stringify({ features, settings, n_simulations: nSimulations, seed, method }),
    }),
  scenarios: (features: FeatureValues, scenarioKeys?: string[]) =>
    request<ScenarioResponse>('/api/scenarios', {
      method: 'POST',
      body: JSON.stringify({ features, scenario_keys: scenarioKeys }),
    }),
  targetSearch: (
    features: FeatureValues,
    targetCrop: string,
    lockedFeatures: string[],
    maxEvaluations = 120,
    seed = 42,
  ) =>
    request<TargetSearchResponse>('/api/target-search', {
      method: 'POST',
      body: JSON.stringify({
        features,
        target_crop: targetCrop,
        locked_features: lockedFeatures,
        max_evaluations: maxEvaluations,
        seed,
      }),
    }),
  evidence: (features: FeatureValues, k = 5) =>
    request<EvidenceResponse>('/api/evidence', {
      method: 'POST',
      body: JSON.stringify({ features, k }),
    }),
  measurementCheck: (
    features: FeatureValues,
    ranges: MeasurementRange[],
    nSimulations = 120,
    seed = 42,
  ) =>
    request<MeasurementCheckResponse>('/api/measurement-check', {
      method: 'POST',
      body: JSON.stringify({
        features,
        ranges,
        n_simulations: nSimulations,
        seed,
      }),
    }),
  demoExamples: () => request<DemoExamplesResponse>('/api/demo-examples'),
  marketSupport: () => request<MarketSupport>('/api/market-support'),
  location: (pincode: string) =>
    request<LocationResponse>('/api/location', {
      method: 'POST',
      body: JSON.stringify({ pincode }),
    }),
  fertilizerGuide: (features: FeatureValues, crop: string) =>
    request<FertilizerGuide>('/api/fertilizer-guide', {
      method: 'POST',
      body: JSON.stringify({ features, crop }),
    }),
  profitAdvisor: (input: ProfitAdvisorRequest) =>
    request<ProfitAdvisorResponse>('/api/profit-advisor', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
};
