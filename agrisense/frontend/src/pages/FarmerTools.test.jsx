import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../api';
import { I18nProvider } from '../i18n';
import { AnalysisProvider } from '../state/AnalysisContext';
import { AuthProvider } from '../state/AuthContext';
import { abstention, metadata, metricsFixture, } from '../test/fixtures';
import { ClassifierPage } from './Classifier';
import { FertilizerPage } from './Fertilizer';
import { LocationPage } from './Location';
vi.mock('../api', () => ({
    api: {
        metadata: vi.fn(),
        metrics: vi.fn(),
        importance: vi.fn(),
        predict: vi.fn(),
        localExplanation: vi.fn(),
        robustnessSuite: vi.fn(),
        locationSearch: vi.fn(),
        locationCrops: vi.fn(),
        locationWeather: vi.fn(),
        fertilizerGuidance: vi.fn(),
        me: vi.fn().mockResolvedValue({ authenticated: false, user: null, latest_recommendation: null }),
        logout: vi.fn().mockResolvedValue({ ok: true }),
    },
    ApiError: class ApiError extends Error {
        constructor(status, detail) {
            super(detail);
            this.status = status;
            this.detail = detail;
        }
    },
}));
const source = (title, url, usedFor) => ({
    title,
    publisher: 'Published source',
    url,
    license: 'CC BY 4.0',
    used_for: usedFor,
});
const match = (district, state, district_lgd) => ({
    district_lgd,
    district,
    state,
    pincodes: ['110001'],
    match_type: 'pincode',
    matched_text: '110001',
    crop_data_available: true,
});
const searchResult = (status, matches, messageCode) => ({
    status,
    kind: 'pincode',
    query: '110001',
    matches,
    message_code: messageCode,
    sources: { postal: source('India Postal Pincode Dataset', 'https://example.test/postal') },
});
const cropResult = {
    status: 'ready',
    message_code: null,
    district: { district_lgd: 94, district: 'New Delhi', state: 'Delhi' },
    season: 'Kharif',
    result_label_code: 'location.commonly_grown',
    crops: [
        {
            crop_key: 'rice',
            crop_name: 'rice',
            area_ha_per_year: 12345,
            share_pct: 35,
            reason_code: 'location.commonly_grown_reason',
            params: { crop: 'rice', season: 'Kharif' },
            source_id: 'upag_apy',
        },
    ],
    note_code: 'location.not_model_prediction',
    sources: {
        upag_apy: source('DES/UPAG district crop area', 'https://example.test/upag', 'Reported crop area by district and season.'),
    },
};
const fertilizerResult = {
    status: 'guidance_available',
    message_code: null,
    crop_key: 'rice',
    region: 'tamil nadu',
    growth_stage: 'tillering',
    nutrient_notes: [],
    ph_note: null,
    rate: null,
    timing: [],
    weather_timing: null,
    next_steps: [],
    sources: {},
    disclaimer_code: 'fert.disclaimer',
};
function renderWithProviders(ui) {
    return render(<I18nProvider>
      <AuthProvider>
        <MemoryRouter>
          <AnalysisProvider>{ui}</AnalysisProvider>
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>);
}
describe('farmer tools in the browser', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        vi.mocked(api.metadata).mockResolvedValue(metadata);
        vi.mocked(api.metrics).mockResolvedValue(metricsFixture);
        vi.mocked(api.locationCrops).mockResolvedValue(cropResult);
        vi.mocked(api.locationWeather).mockRejectedValue(new Error('unexpected weather call'));
        vi.mocked(api.fertilizerGuidance).mockResolvedValue(fertilizerResult);
    });
    it('shows a clear error for an invalid PIN and does not invent crops', async () => {
        vi.mocked(api.locationSearch).mockResolvedValue(searchResult('not_found', [], 'location.pincode_unknown'));
        renderWithProviders(<LocationPage />);
        fireEvent.change(screen.getByLabelText('Place or PIN code'), { target: { value: '12345' } });
        fireEvent.click(screen.getByRole('button', { name: 'Search' }));
        expect(await screen.findByText(/PIN code is not in the bundled India postal index/i)).toBeInTheDocument();
        expect(api.locationCrops).not.toHaveBeenCalled();
        expect(screen.queryByText('Commonly grown here')).toBeNull();
    });
    it('asks the farmer to disambiguate and labels chosen crops as commonly grown, not predictions', async () => {
        vi.mocked(api.locationSearch).mockResolvedValue(searchResult('ambiguous', [match('New Delhi', 'Delhi', 94), match('South East', 'Delhi', 145)], 'location.ambiguous'));
        renderWithProviders(<LocationPage />);
        fireEvent.change(screen.getByLabelText('Place or PIN code'), { target: { value: '110003' } });
        fireEvent.click(screen.getByRole('button', { name: 'Search' }));
        expect(await screen.findByText(/Several places matched/i)).toBeInTheDocument();
        expect(api.locationCrops).not.toHaveBeenCalled();
        expect(screen.queryByText('Commonly grown here')).toBeNull();
        fireEvent.click(screen.getByText('New Delhi, Delhi').closest('button'));
        await waitFor(() => expect(api.locationCrops).toHaveBeenCalledWith(94, 'Kharif'));
        expect(await screen.findAllByText('Commonly grown here')).not.toHaveLength(0);
        expect(await screen.findAllByText(/reported crop area/i)).not.toHaveLength(0);
        expect(screen.queryByText(/recommended crop/i)).toBeNull();
    });
    it('offers manual weather when the location weather service is unavailable', async () => {
        vi.mocked(api.locationSearch).mockResolvedValue(searchResult('matched', [match('New Delhi', 'Delhi', 94)], null));
        vi.mocked(api.locationWeather).mockRejectedValue(new ApiError(503, 'Location weather is temporarily unavailable. Enter the weather conditions manually.'));
        renderWithProviders(<FertilizerPage />);
        fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Delhi' } });
        fireEvent.change(screen.getByLabelText('District'), { target: { value: 'New Delhi' } });
        fireEvent.click(screen.getByRole('button', { name: /Get weather for this location/i }));
        expect(await screen.findByText(/Enter the weather conditions manually/i)).toBeInTheDocument();
        expect(screen.queryByText(/Model not trained/i)).toBeNull();
        expect(screen.getByLabelText(/Maximum daily rainfall/i)).toBeInTheDocument();
    });
    it('withholds a rate and asks for the missing soil unit', async () => {
        vi.mocked(api.fertilizerGuidance).mockResolvedValue({
            ...fertilizerResult,
            status: 'partial',
            next_steps: [{ code: 'next_step.soil_unit_missing' }],
        });
        renderWithProviders(<FertilizerPage />);
        fireEvent.click(screen.getByRole('button', { name: /Show guidance/i }));
        expect(await screen.findByText(/No rate is shown until/i)).toBeInTheDocument();
        expect(screen.getByText(/Enter the soil-test unit printed on your lab report/i)).toBeInTheDocument();
    });
    it('shows published guidance beside its citation', async () => {
        vi.mocked(api.fertilizerGuidance).mockResolvedValue({
            ...fertilizerResult,
            rate: {
                dose_kg_ha: { N: 50, P2O5: 25, K2O: 25 },
                note_code: 'fert.blanket_dose_note',
                products: [{ key: 'urea', nutrient: 'N', content_pct: 46, source_id: 'tnau_fertilizer_materials' }],
                source_ids: ['tnau_crop_guide'],
            },
            sources: {
                tnau_crop_guide: source('TNAU Crop Production Guide', 'https://example.test/tnau', 'Published rate for rice in Tamil Nadu.'),
            },
        });
        renderWithProviders(<FertilizerPage />);
        fireEvent.click(screen.getByRole('button', { name: /Show guidance/i }));
        expect(await screen.findByRole('link', { name: /TNAU Crop Production Guide/i })).toHaveAttribute('href', 'https://example.test/tnau');
        expect(screen.getByText(/Published blanket dose in kg\/ha/i)).toBeInTheDocument();
        expect(screen.getByText(/Published rate for rice in Tamil Nadu/i)).toBeInTheDocument();
    });
    it('withholds confidence for a low-confidence classification', async () => {
        vi.mocked(api.predict).mockResolvedValue(abstention);
        renderWithProviders(<ClassifierPage />);
        fireEvent.click(await screen.findByRole('button', { name: /get recommendation/i }));
        await waitFor(() => expect(api.predict).toHaveBeenCalled());
        expect(await screen.findAllByText('Withheld')).not.toHaveLength(0);
        expect(screen.queryByText('94.0%')).toBeNull();
        expect(screen.getAllByText(/ranked outputs above are model signals only/i).length).toBeGreaterThan(0);
    });
});
