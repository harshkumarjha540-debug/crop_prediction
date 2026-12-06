import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { AnalysisProvider } from '../state/AnalysisContext';
import { AuthProvider } from '../state/AuthContext';
import { metadata, metricsFixture } from '../test/fixtures';
import { DashboardPage } from './Dashboard';

vi.mock('../api', () => ({
    api: {
        metadata: vi.fn(),
        metrics: vi.fn(),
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
          <DashboardPage />
        </MemoryRouter>
      </AnalysisProvider>
    </AuthProvider>);
}

describe('dashboard page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(api.metadata).mockResolvedValue(metadata);
        vi.mocked(api.metrics).mockResolvedValue(metricsFixture);
    });

    it('keeps the primary prediction but leaves detailed evidence to the recommendation page', async () => {
        renderPage();
        expect(await screen.findByText('Current crop evidence')).toBeInTheDocument();
        expect(screen.getByText('Awaiting a classification')).toBeInTheDocument();
        expect(screen.queryByText('What “suitability” means here')).not.toBeInTheDocument();
        expect(screen.queryByText('Measurements behind this view')).not.toBeInTheDocument();
        expect(screen.queryByText('Why the decision was accepted or withheld')).not.toBeInTheDocument();
        expect(screen.queryByText('How this model was checked')).not.toBeInTheDocument();
    });

    it('offers quick links to the main tools', async () => {
        renderPage();
        expect(await screen.findByText('Find crops by area')).toBeInTheDocument();
        expect(screen.getByText('Fertilizer guidance')).toBeInTheDocument();
        expect(screen.getByText('Get Crop Recommendation')).toBeInTheDocument();
    });
});
