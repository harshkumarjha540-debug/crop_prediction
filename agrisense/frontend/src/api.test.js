import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';
import { VALUES } from './test/fixtures';
function mockFetch(payload) {
    const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => payload,
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});
describe('API client', () => {
    it('loads metadata and metrics from the real read endpoints', async () => {
        const fetchMock = mockFetch({});
        await api.metadata();
        await api.metrics();
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            '/api/metadata',
            '/api/metrics',
        ]);
    });
    it('sends the seven features and simulation count to the classifier', async () => {
        const fetchMock = mockFetch({ decision_status: 'abstain', candidates: [] });
        await api.predict(VALUES, 32);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/predict');
        expect(init.method).toBe('POST');
        expect(init.credentials).toBe('include');
        expect(JSON.parse(String(init.body))).toEqual({
            features: VALUES,
            include_stability: true,
            stability_simulations: 32,
        });
    });
    it('turns backend error details into typed errors', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: false,
            status: 503,
            json: async () => ({ detail: 'The trained model is not available.' }),
        }));
        await expect(api.predict(VALUES)).rejects.toBeInstanceOf(ApiError);
        await expect(api.predict(VALUES)).rejects.toMatchObject({
            status: 503,
            detail: 'The trained model is not available.',
        });
    });
});
