import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { ErrorState, StatusPill } from './ui';
describe('shared UI states', () => {
    it('shows the model-missing message only when the backend reports a missing model', () => {
        render(<I18nProvider>
        <ErrorState error={{ status: 503, detail: 'The trained model is not available. Run python -m ml.train.' }}/>
      </I18nProvider>);
        expect(screen.getByText('Model not trained')).toBeInTheDocument();
        expect(screen.getByText('python -m ml.train')).toBeInTheDocument();
    });
    it('does not show the training command for a location or weather outage', () => {
        render(<I18nProvider>
        <ErrorState error={{ status: 503, detail: 'Location weather is temporarily unavailable.' }}/>
      </I18nProvider>);
        expect(screen.getByText('Unable to load result')).toBeInTheDocument();
        expect(screen.queryByText('Model not trained')).toBeNull();
        expect(screen.queryByText('python -m ml.train')).toBeNull();
    });
    it('offers a retry action when one is supplied', () => {
        const retry = vi.fn();
        render(<I18nProvider>
        <ErrorState message="Network error" onRetry={retry}/>
      </I18nProvider>);
        screen.getByRole('button', { name: /retry/i }).click();
        expect(retry).toHaveBeenCalledOnce();
    });
    it('labels abstention clearly', () => {
        render(<I18nProvider>
        <StatusPill status="abstain"/>
      </I18nProvider>);
        expect(screen.getByText('Abstaining')).toBeInTheDocument();
    });
});
