import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { AuthProvider } from '../state/AuthContext';
import { Layout } from './Layout';
vi.mock('../api', () => ({
    api: {
        me: vi.fn().mockResolvedValue({ authenticated: false, user: null, latest_recommendation: null }),
        logout: vi.fn().mockResolvedValue({ ok: true }),
    },
    ApiError: class ApiError extends Error {
    },
}));
function renderLayout(path = '/') {
    return render(<I18nProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<div>Dashboard view</div>}/>
              <Route path="/recommend" element={<div>Recommend view</div>}/>
              <Route path="/location" element={<div>Location view</div>}/>
              <Route path="/fertilizer" element={<div>Fertilizer view</div>}/>
              <Route path="/guidance" element={<div>Guidance view</div>}/>
              <Route path="/help" element={<div>Help view</div>}/>
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>);
}
const LINKS = [
    ['/', 'Dashboard'],
    ['/recommend', 'Crop recommendation'],
    ['/location', 'Find crops by area'],
    ['/fertilizer', 'Fertilizer guidance'],
    ['/guidance', 'When to abstain'],
    ['/help', 'How to use'],
];
describe('app navigation', () => {
    it('exposes dashboard, recommendation, and tools in the main nav', async () => {
        renderLayout();
        const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
        const links = within(nav).getAllByRole('link');
        expect(links.map((link) => link.getAttribute('href'))).toEqual(LINKS.map(([href]) => href));
        expect(links.map((link) => link.textContent)).toEqual(LINKS.map(([, label]) => label));
    });
    it('marks the current destination as active', async () => {
        renderLayout('/help');
        const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
        expect(within(nav).getByRole('link', { name: 'How to use' })).toHaveAttribute('aria-current', 'page');
    });
    it('offers the language selector in native scripts on mobile and desktop', async () => {
        renderLayout();
        const selectors = await screen.findAllByRole('combobox', { name: 'Language' });
        expect(selectors).toHaveLength(2);
    });
});
