import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { AnalysisProvider } from '../state/AnalysisContext';
import { AuthProvider } from '../state/AuthContext';
import { abstention, metadata, metricsFixture, recommendation, VALUES } from '../test/fixtures';
import { ClassifierPage } from './Classifier';
vi.mock('../api', () => ({
    api: {
        metadata: vi.fn(),
        metrics: vi.fn(),
        importance: vi.fn(),
        predict: vi.fn(),
        localExplanation: vi.fn(),
        robustnessSuite: vi.fn(),
        me: vi.fn().mockResolvedValue({
            authenticated: true,
            user: { id: 1, name: 'Test User', email: 'test@example.com', created_at: '2026-01-01T00:00:00Z' },
            latest_recommendation: null,
        }),
    },
    ApiError: class ApiError extends Error {
        constructor(status, detail) {
            super(detail);
            this.status = status;
            this.detail = detail;
        }
    },
}));
function renderPage() {
    return render(<AuthProvider>
      <AnalysisProvider>
        <MemoryRouter>
          <ClassifierPage />
        </MemoryRouter>
      </AnalysisProvider>
    </AuthProvider>);
}
describe('crop recommendation page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(api.metadata).mockResolvedValue(metadata);
        vi.mocked(api.metrics).mockResolvedValue(metricsFixture);
        vi.mocked(api.predict).mockResolvedValue(recommendation);
    });
    it('starts with an empty result and predicts from the seven shared inputs', async () => {
        renderPage();
        expect(await screen.findByText('No result yet')).toBeInTheDocument();
        const classifyButton = await screen.findByRole('button', { name: /get recommendation/i });
        expect(classifyButton).toBeEnabled();
        fireEvent.click(classifyButton);
        await waitFor(() => expect(api.predict).toHaveBeenCalledWith(VALUES, 32));
        expect((await screen.findAllByText('rice')).length).toBeGreaterThan(0);
    });
    it('blocks physically invalid measurements before a request is sent', async () => {
        renderPage();
        await screen.findByText('No result yet');
        await screen.findByRole('button', { name: /get recommendation/i });
        fireEvent.change(screen.getByLabelText('N numeric input'), { target: { value: '-1' } });
        expect(screen.getByText('Must be at least 0.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /get recommendation/i })).toBeDisabled();
        expect(api.predict).not.toHaveBeenCalled();
    });
    it('withholds the predicted crop and confidence when the backend abstains', async () => {
        vi.mocked(api.predict).mockResolvedValue(abstention);
        renderPage();
        await screen.findByText('No result yet');
        fireEvent.click(await screen.findByRole('button', { name: /get recommendation/i }));
        expect(await screen.findByText('Insufficient evidence for a confident recommendation')).toBeInTheDocument();
        expect(screen.getAllByText('Withheld').length).toBeGreaterThan(0);
    });
    it('shows the definition, input conditions, evidence gates and validation context below the result', async () => {
        renderPage();
        expect(await screen.findByText('What “suitability” means here')).toBeInTheDocument();
        expect(screen.getByText('Measurements behind this view')).toBeInTheDocument();
        expect(screen.getByText('Why the decision was accepted or withheld')).toBeInTheDocument();
        expect(screen.getByText('How this model was checked')).toBeInTheDocument();
    });
});
