import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';
import type { FeatureValues } from './types';

const VALUES: FeatureValues = {
  N: 90,
  P: 42,
  K: 43,
  temperature: 20.88,
  humidity: 82,
  ph: 6.5,
  rainfall: 202.9,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API client', () => {
  it('sends the seven features to the prediction endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ decision_status: 'caution', candidates: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await api.predict(VALUES, true, 32);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/predict');
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body));
    expect(body.features).toEqual(VALUES);
    expect(body.stability_simulations).toBe(32);
  });

  it('turns backend error details into typed errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ detail: 'The trained model is not available.' }),
      }),
    );
    await expect(api.predict(VALUES)).rejects.toMatchObject({
      status: 503,
      detail: 'The trained model is not available.',
    });
    await expect(api.predict(VALUES)).rejects.toBeInstanceOf(ApiError);
  });

  it('posts typed experiment requests with snake_case bodies', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    await api.targetSearch(VALUES, 'rice', ['N'], 60, 7);
    await api.evidence(VALUES, 5);
    await api.measurementCheck(VALUES, [{ feature: 'ph', lower: 6, upper: 7 }], 30, 9);

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls.map(([url]) => url)).toEqual([
      '/api/target-search',
      '/api/evidence',
      '/api/measurement-check',
    ]);
    expect(JSON.parse(String(calls[0][1].body))).toMatchObject({
      target_crop: 'rice',
      locked_features: ['N'],
      max_evaluations: 60,
      seed: 7,
    });
    expect(JSON.parse(String(calls[2][1].body))).toMatchObject({
      n_simulations: 30,
      ranges: [{ feature: 'ph', lower: 6, upper: 7 }],
    });
  });

  it('loads real demo examples from the backend', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ examples: [], dataset_source: {}, note: '' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await api.demoExamples();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/demo-examples');
  });

  it('calls the location, market-support, fertilizer and profit-advisor endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    await api.marketSupport();
    await api.location('411001');
    await api.fertilizerGuide(VALUES, 'rice');
    await api.profitAdvisor({
      features: VALUES,
      state: 'Maharashtra',
      district: 'Pune',
      yield_qtl_per_acre: 20,
      cost_per_acre: 25000,
    });

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls.map(([url]) => url)).toEqual([
      '/api/market-support',
      '/api/location',
      '/api/fertilizer-guide',
      '/api/profit-advisor',
    ]);
    expect(JSON.parse(String(calls[1][1].body))).toEqual({ pincode: '411001' });
    expect(JSON.parse(String(calls[2][1].body))).toMatchObject({ crop: 'rice', features: VALUES });
    expect(JSON.parse(String(calls[3][1].body))).toMatchObject({
      state: 'Maharashtra',
      district: 'Pune',
      yield_qtl_per_acre: 20,
      cost_per_acre: 25000,
    });
  });
});
