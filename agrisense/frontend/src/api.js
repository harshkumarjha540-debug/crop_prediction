export class ApiError extends Error {
    constructor(status, detail) {
        super(detail);
        this.name = 'ApiError';
        this.status = status;
        this.detail = detail;
    }
}
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
async function request(path, init) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
        const response = await fetch(`${API_BASE_URL}${path}`, {
            ...init,
            signal: controller.signal,
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
        });
        if (!response.ok) {
            let detail = `Request failed with status ${response.status}`;
            try {
                const body = (await response.json());
                if (body.detail)
                    detail = body.detail;
            }
            catch {
                // Keep the status-based message when the body is not JSON.
            }
            throw new ApiError(response.status, detail);
        }
        return (await response.json());
    }
    catch (error) {
        if (error instanceof ApiError)
            throw error;
        if (controller.signal.aborted) {
            throw new ApiError(0, 'The backend did not respond in time. Check that FastAPI is running.');
        }
        throw new ApiError(0, error instanceof Error ? error.message : 'Network error');
    }
    finally {
        clearTimeout(timeout);
    }
}
const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });
export const api = {
    metadata: () => request('/api/metadata'),
    metrics: () => request('/api/metrics'),
    me: () => request('/api/auth/me'),
    register: (payload) => post('/api/auth/register', payload),
    login: (payload) => post('/api/auth/login', payload),
    logout: () => post('/api/auth/logout', {}),
    history: () => request('/api/recommendations/history'),
    predict: (features, stabilitySimulations = 32) => post('/api/predict', {
        features,
        include_stability: true,
        stability_simulations: stabilitySimulations,
    }),
    locationSearch: (query) => post('/api/location/search', { query }),
    locationCrops: (district_lgd, season) => post('/api/location/crops', { district_lgd, season }),
    locationWeather: (district_lgd, district, state) => post('/api/location/weather', { district_lgd, district, state }),
    fertilizerGuidance: (payload) => post('/api/fertilizer-guidance', payload),
};
