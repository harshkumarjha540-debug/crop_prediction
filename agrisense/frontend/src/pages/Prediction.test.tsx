import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { Layout } from '../components/Layout';
import type { DemoExamplesResponse, FeatureValues, Metadata, PredictionResponse } from '../types';
import { PredictionPage } from './Prediction';

vi.mock('../api', () => ({
  api: {
    metadata: vi.fn(),
    metrics: vi.fn(),
    importance: vi.fn(),
    eda: vi.fn(),
    predict: vi.fn(),
    robustness: vi.fn(),
    scenarios: vi.fn(),
    demoExamples: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    detail: string;
    constructor(status: number, detail: string) {
      super(detail);
      this.status = status;
      this.detail = detail;
    }
  },
}));

const KEYS: Array<keyof FeatureValues> = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'];
const VALUES: FeatureValues = {
  N: 90,
  P: 42,
  K: 43,
  temperature: 20.88,
  humidity: 82,
  ph: 6.5,
  rainfall: 202.9,
};

const metadata = {
  model_version: 'agrisense-test',
  trained_at_utc: '2026-01-01T00:00:00Z',
  seed: 42,
  feature_order: KEYS,
  feature_meta: Object.fromEntries(KEYS.map((key) => [key, { label: key, unit: '', description: '' }])) as Metadata['feature_meta'],
  physical_bounds: {},
  classes: ['rice', 'maize', 'wheat'],
  dataset: {
    source: {},
    fingerprint: { path: '', bytes: 0, sha256: 'abc' },
    profile: {
      dimensions: { rows: 2200, columns: 8 },
      class_distribution: [],
      feature_ranges: Object.fromEntries(KEYS.map((key) => [key, [0, 300] as [number, number]])),
    },
    cleaning_report: {},
  },
  split: { strategy: '', folds: 5, counts: {} },
  model_comparison: { results: [], chosen: { model: 'x', cv_f1_macro_mean: 0.9 }, engineered_feature_gain: 0, keep_engineered_features: false },
  model_selection: { selection: {}, calibration: {}, searches: [] },
  abstention_thresholds: { min_stability: 0.5 },
  support_detector: { k: 5, threshold: 1, method: '' },
  robustness_config: {},
  package_versions: {},
  limitations: [],
  example_input: VALUES,
} as Metadata;

const prediction: PredictionResponse = {
  decision_status: 'abstain',
  recommended_crop: null,
  candidates: [
    { crop: 'rice', probability: 0.35, rank: 1, trusted: false, display_note: 'Untrusted model output (abstention)' },
    { crop: 'maize', probability: 0.34, rank: 2, trusted: false, display_note: 'Untrusted model output (abstention)' },
    { crop: 'wheat', probability: 0.31, rank: 3, trusted: false, display_note: 'Untrusted model output (abstention)' },
  ],
  probabilities: { rice: 0.35, maize: 0.34, wheat: 0.31 },
  top_two_margin: 0.01,
  data_support: {
    supported: false,
    distance: 9,
    threshold: 2,
    neighbors_within_threshold: 0,
    neighbor_labels: ['rice'],
    neighbor_agreement: 1,
    neighbor_conflict: 0,
    nearest_training_crop: 'rice',
    out_of_range_features: ['temperature'],
  },
  stability: {
    label_retention_fraction: 0.2,
    crop_switch_fraction: 0.8,
    simulations: 32,
    method: 'bounded',
    interpretation: 'Sensitivity test.',
  },
  warnings: ['Few training examples resemble these measurements.'],
  reason_codes: ['LOW_DATA_SUPPORT', 'AMBIGUOUS_TOP_TWO'],
  model_version: 'agrisense-test',
};

const demoExamples = {
  examples: [
    {
      key: 'supported',
      title: 'A supported prediction',
      prompt: 'Try this real row.',
      tooltip: 'A real training row with good support.',
      features: { ...VALUES, N: 123 },
      training_row_index: 12,
      source_partition: 'training',
    },
    {
      key: 'unsupported',
      title: 'A low-support case',
      prompt: 'Try this low-support row.',
      tooltip: 'A real row that triggers the support gate.',
      features: { ...VALUES, ph: 8.9 },
      training_row_index: 34,
      source_partition: 'training',
    },
  ],
  dataset_source: {
    name: 'Crop Recommendation Dataset',
    author: 'Atharva Ingle',
    dataset_sha256: 'abc123',
  },
  note: 'All examples come from the supplied dataset.',
} as DemoExamplesResponse;

describe('Prediction page', () => {
  beforeEach(() => {
    vi.mocked(api.metadata).mockResolvedValue(metadata);
    vi.mocked(api.predict).mockResolvedValue(prediction);
    vi.mocked(api.demoExamples).mockResolvedValue(demoExamples);
  });

  it('renders seven real inputs and an abstaining prediction', async () => {
    render(
      <MemoryRouter>
        <PredictionPage />
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText('N numeric input')).toBeInTheDocument();
    expect(screen.getByLabelText('rainfall slider')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Predict crop/i }));

    expect(await screen.findByText('No confident recommendation')).toBeInTheDocument();
    expect(screen.getByText('Abstaining')).toBeInTheDocument();
    expect(screen.getAllByText(/untrusted model output/i).length).toBeGreaterThan(0);
    expect(screen.getByText('Few training examples resemble these measurements.')).toBeInTheDocument();
    const reasons = screen.getByText('Why this decision').closest('section') as HTMLElement;
    expect(within(reasons).getByText(/LOW_DATA_SUPPORT/)).toBeInTheDocument();
  });

  it('loads a guided real example into the measurement form', async () => {
    render(
      <MemoryRouter>
        <PredictionPage />
      </MemoryRouter>,
    );

    const nInput = await screen.findByLabelText('N numeric input');
    expect(nInput).toHaveValue(VALUES.N);

    fireEvent.click(await screen.findByRole('button', { name: /A supported prediction/i }));

    expect(nInput).toHaveValue(123);
  });

  it('shows a model-missing error state', async () => {
    vi.mocked(api.predict).mockRejectedValueOnce({
      status: 503,
      detail: 'The trained model is not available.',
    });
    render(
      <MemoryRouter>
        <PredictionPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Predict crop/i }));
    expect(await screen.findByText('Model not trained')).toBeInTheDocument();
  });

  it('provides mobile navigation access in the shared layout', () => {
    render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    );
    const menu = screen.getByRole('button', { name: 'Open navigation' });
    expect(menu).toHaveClass('md:hidden');
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav.closest('aside')).toHaveClass('md:translate-x-0');
    fireEvent.click(menu);
    expect(screen.getByRole('button', { name: 'Close navigation' })).toBeInTheDocument();
  });
});
