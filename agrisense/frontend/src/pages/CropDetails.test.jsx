import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CropDetailsPage } from './CropDetails';
function renderCropPage(entry = '/crops/rice') {
    return render(<MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/crops/:cropSlug" element={<CropDetailsPage />}/>
      </Routes>
    </MemoryRouter>);
}
describe('crop details page', () => {
    it('shows the requested crop with labelled photo, growing guidance and references', () => {
        renderCropPage();
        expect(screen.getByRole('heading', { name: 'rice' })).toBeInTheDocument();
        expect(screen.getByText('Photo:')).toBeInTheDocument();
        expect(screen.getByAltText(/rice panicle/i)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /image credit/i })).toHaveAttribute('href', expect.stringContaining('commons.wikimedia.org'));
        ['Origin', 'Growing conditions', 'Temperature', 'Rainfall and irrigation', 'Soil pH', 'Nutrient requirements',
            'Nitrogen (N)', 'Phosphorus (P)', 'Potassium (K)', 'Planting and harvesting', 'Typical planting season',
            'Signs the crop is ready', 'Uses and nutritional value', 'Reliable references'].forEach((label) => {
            expect(screen.getByText(label)).toBeInTheDocument();
        });
        expect(screen.getAllByRole('link', { name: /back to prediction/i })[0]).toHaveAttribute('href', '/classify');
        expect(screen.getByRole('link', { name: /crop production guide 2012/i })).toHaveAttribute('href', expect.stringContaining('agritech.tnau.ac.in'));
    });
    it('returns to the dashboard when the link came from the dashboard', () => {
        renderCropPage({ pathname: '/crops/rice', state: { from: '/' } });
        expect(screen.getAllByRole('link', { name: /back to prediction/i })[0]).toHaveAttribute('href', '/');
    });
    it('handles aliases and unknown crops without inventing details', () => {
        renderCropPage('/crops/paddy');
        expect(screen.getByRole('heading', { name: 'rice' })).toBeInTheDocument();
        expect(screen.getByText(/This page was reached through the alias/)).toBeInTheDocument();
    });
    it('shows a clear not-found state for unsupported slugs', () => {
        renderCropPage('/crops/dragonfruit');
        expect(screen.getByText('No details for this crop yet')).toBeInTheDocument();
        expect(screen.getAllByRole('link', { name: /back to prediction/i })[0]).toHaveAttribute('href', '/classify');
    });
});
