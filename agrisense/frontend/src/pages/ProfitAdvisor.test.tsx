import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import type {
  DemoExamplesResponse,
  FeatureValues,
  MarketSupport,
  Metadata,
  ProfitAdvisorResponse,
} from '../types';
import { ProfitAdvisorPage } from './ProfitAdvisor';

vi.mock('../api', () => ({
  api: {
    metadata: vi.fn(),
    marketSupport: vi.fn(),
    demoExamples: vi.fn(),
    location: vi.fn(),
    profitAdvisor: vi.fn(),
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
  classes: ['rice', 'maize'],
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

const marketSupport = {
  supported_states: ['Maharashtra', 'Punjab'],
  source: 'Test Mandi API',
  url: 'https://example.test/v1',
  unit: 'INR per quintal (wholesale modal price)',
  note: 'Live modal price is a market signal, not measured crop demand.',
  location_source: 'Test pincode API',
} as MarketSupport;

const demoExamples = {
  examples: [
    {
      key: 'supported',
      title: 'A supported prediction',
      prompt: 'Try this real row.',
      tooltip: 'A real training row.',
      features: VALUES,
      training_row_index: 12,
      source_partition: 'training',
    },
  ],
  dataset_source: { name: 'Crop Recommendation Dataset' },
  note: 'Real rows.',
} as DemoExamplesResponse;

const candidate = {
  crop: 'rice',
  rank: 1,
  model_probability: 0.7,
  market_price: {
    modal_price_inr_per_quintal: 3000,
    price_date: '2026-11-25',
    age_days: 2,
    market_count: 4,
    sample_count: 12,
    district_filter_applied: false,
  },
  yield_qtl_per_acre: 20,
  cost_per_acre: 25000,
  gross_income_inr: 60000,
  gross_margin_inr: 35000,
  model_weighted_margin_inr: 24500,
  fertilizer_emphasis: 'balanced_npk',
  note: null,
};

const guide = {
  crop: 'rice',
  source_crop_rows: 60,
  nutrients: [
    {
      nutrient: 'N' as const,
      label: 'Nitrogen',
      value: 90,
      crop_median: 80,
      crop_p25: 60,
      crop_p75: 100,
      percentile: 0.6,
      status: 'typical' as const,
      interpretation: 'Your N is in the middle half of recorded rice examples.',
    },
  ],
  emphasis: 'balanced_npk',
  headline: 'Balanced NPK emphasis fits this comparison.',
  advice: ['A balanced NPK emphasis fits the dataset comparison.'],
  caveats: ['Nutrient values stay on the documented dataset scale.'],
  disclaimer: 'Dataset-based nutrient emphasis only; no dose or schedule is produced.',
  dataset_source: { name: 'Crop Recommendation Dataset' },
};

const advisorResponse = {
  location: { state: 'Maharashtra', district: 'Pune', pincode: '411001', source: 'India Post pincode API' },
  model_status: 'recommendation_available',
  recommended: candidate,
  candidates: [candidate],
  fertilizer_guide: guide,
  price_source: {
    name: 'Test Mandi API',
    url: 'https://example.test/v1',
    supported_states: ['Maharashtra'],
    state: 'Maharashtra',
    district_requested: 'Pune',
    latest_fetched_at: '2026-11-25T00:00:00Z',
    unpriced_crops: [],
    stale_notice: null,
    unit: 'INR per quintal (wholesale modal price)',
  },
  explanation: 'rice has the highest model-weighted margin.',
  disclaimer: 'Gross margin is decision support, not a profit guarantee.',
} as ProfitAdvisorResponse;

describe('Profit advisor page', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(api.metadata).mockResolvedValue(metadata);
    vi.mocked(api.marketSupport).mockResolvedValue(marketSupport);
    vi.mocked(api.demoExamples).mockResolvedValue(demoExamples);
    vi.mocked(api.location).mockResolvedValue({
      pincode: '411001',
      state: 'Maharashtra',
      district: 'Pune',
      source: 'Test pincode API',
      note: 'Postal district is an approximation.',
    });
    vi.mocked(api.profitAdvisor).mockResolvedValue(advisorResponse);
  });

  it('resolves the pincode, runs the advisor and shows the nutrient focus', async () => {
    render(
      <MemoryRouter>
        <ProfitAdvisorPage />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText('Farmer pincode'), { target: { value: '411001' } });
    fireEvent.click(screen.getByRole('button', { name: /Find/i }));
    expect(await screen.findByDisplayValue('Maharashtra')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Pune')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Recommend by profit/i }));

    expect(await screen.findByRole('heading', { name: 'rice' })).toBeInTheDocument();
    expect(screen.getAllByText(/35,000/).length).toBeGreaterThan(0);
    expect(screen.getByText('Balanced NPK emphasis fits this comparison.')).toBeInTheDocument();
    expect(screen.getByText(/not measured crop demand/i)).toBeInTheDocument();
    expect(api.profitAdvisor).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'Maharashtra', district: 'Pune', pincode: '411001' }),
    );
  });

  it('does not present an abstaining shortlist as a recommendation', async () => {
    vi.mocked(api.profitAdvisor).mockResolvedValueOnce({
      ...advisorResponse,
      model_status: 'abstain',
      recommended: null,
      explanation: 'The crop model abstained; the shortlist is exploratory.',
    });
    render(
      <MemoryRouter>
        <ProfitAdvisorPage />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText('Mandi state'), { target: { value: 'Maharashtra' } });
    fireEvent.click(await screen.findByRole('button', { name: /Recommend by profit/i }));

    expect(await screen.findByRole('heading', { name: 'rice (not recommended)' })).toBeInTheDocument();
    expect(screen.getByText('Abstaining')).toBeInTheDocument();
    expect(screen.getByText(/abstained; the shortlist is exploratory/i)).toBeInTheDocument();
  });

  it('shows the live-data error returned by the backend', async () => {
    vi.mocked(api.profitAdvisor).mockRejectedValueOnce({
      status: 502,
      detail: 'Live market service is unreachable.',
    });
    render(
      <MemoryRouter>
        <ProfitAdvisorPage />
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByLabelText('Mandi state'), { target: { value: 'Maharashtra' } });
    fireEvent.click(await screen.findByRole('button', { name: /Recommend by profit/i }));

    expect(await screen.findByText('Live market service is unreachable.')).toBeInTheDocument();
  });
});
