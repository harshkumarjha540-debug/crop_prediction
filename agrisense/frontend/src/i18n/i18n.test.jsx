import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { FeatureForm } from '../components/FeatureForm';
import { LanguageSelector } from '../components/LanguageSelector';
import { Layout } from '../components/Layout';
import { AnalysisProvider } from '../state/AnalysisContext';
import { VALUES, metadata, metricsFixture } from '../test/fixtures';
import { I18nProvider } from './index';
import { LANGUAGE_STORAGE_KEY } from './translations';
import { AuthProvider } from '../state/AuthContext';
vi.mock('../api', () => ({
    api: {
        metadata: vi.fn(),
        metrics: vi.fn(),
        importance: vi.fn(),
        predict: vi.fn(),
        localExplanation: vi.fn(),
        robustnessSuite: vi.fn(),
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
function renderLayout() {
    return render(<I18nProvider>
      <AuthProvider>
        <MemoryRouter>
          <Layout />
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>);
}
describe('language selection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        vi.mocked(api.metadata).mockResolvedValue(metadata);
        vi.mocked(api.metrics).mockResolvedValue(metricsFixture);
    });
    it('translates navigation immediately and keeps the chosen language after a refresh', async () => {
        const first = renderLayout();
        expect((await screen.findAllByRole('link', { name: 'Crop recommendation' })).length).toBeGreaterThan(0);
        fireEvent.change(screen.getAllByRole('combobox', { name: 'Language' })[0], { target: { value: 'hi' } });
        expect((await screen.findAllByRole('link', { name: 'फसल अनुशंसा' })).length).toBeGreaterThan(0);
        expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
        expect(document.documentElement.lang).toBe('hi');
        first.unmount();
        renderLayout();
        expect(screen.getAllByRole('link', { name: 'फसल अनुशंसा' }).length).toBeGreaterThan(0);
        expect(screen.queryByRole('link', { name: 'Crop classifier' })).toBeNull();
    });
    it('keeps entered measurement values when the language changes', async () => {
        const onChange = vi.fn();
        const { container } = render(<I18nProvider>
        <LanguageSelector />
        <AnalysisProvider>
          <FeatureForm values={VALUES} onChange={onChange}/>
        </AnalysisProvider>
      </I18nProvider>);
        const input = container.querySelector('#feature-N');
        fireEvent.change(input, { target: { value: '123' } });
        expect(input.value).toBe('123');
        fireEvent.change(screen.getAllByRole('combobox', { name: 'Language' })[0], { target: { value: 'hi' } });
        await waitFor(() => expect(screen.getByText('तापमान')).toBeInTheDocument());
        expect(container.querySelector('#feature-N').value).toBe('123');
        expect(onChange).toHaveBeenCalled();
    });
});
