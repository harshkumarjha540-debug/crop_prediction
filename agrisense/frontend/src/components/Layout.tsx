import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Compass,
  FileText,
  FlaskConical,
  GitCompareArrows,
  Leaf,
  LayoutDashboard,
  Menu,
  NotebookPen,
  Presentation,
  ScanSearch,
  ScatterChart,
  Sprout,
  TrendingUp,
  X,
} from 'lucide-react';

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/predict', label: 'Crop Prediction', icon: Sprout },
  { to: '/profit-advisor', label: 'Profit Advisor', icon: TrendingUp },
  { to: '/target', label: 'Target Crop Explorer', icon: Compass },
  { to: '/measurement-check', label: 'Smart Measurement Check', icon: ScanSearch },
  { to: '/fields', label: 'My Fields', icon: NotebookPen },
  { to: '/compare', label: 'Field Comparison', icon: GitCompareArrows },
  { to: '/report', label: 'Prediction Report', icon: FileText },
  { to: '/demo', label: 'Guided Demo', icon: Presentation },
  { to: '/eda', label: 'Data Exploration', icon: ScatterChart },
  { to: '/models', label: 'Model Comparison', icon: GitCompareArrows },
  { to: '/importance', label: 'Feature Importance', icon: BarChart3 },
  { to: '/robustness', label: 'Robustness Lab', icon: FlaskConical },
  { to: '/methodology', label: 'Methodology', icon: BookOpen },
];

const TITLES: Record<string, string> = {
  '/': 'Project overview',
  '/predict': 'Crop prediction',
  '/profit-advisor': 'Location and profit advisor',
  '/target': 'Target crop explorer',
  '/measurement-check': 'Smart measurement check',
  '/fields': 'My fields',
  '/compare': 'Field and crop comparison',
  '/report': 'Shareable prediction report',
  '/demo': 'Guided demo',
  '/eda': 'Exploratory data analysis',
  '/models': 'Model comparison',
  '/importance': 'Feature importance',
  '/robustness': 'Robustness lab',
  '/methodology': 'Methodology & limitations',
};

export function Layout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const title = TITLES[location.pathname] ?? 'AgriSense';

  return (
    <div className="min-h-screen">
      {open && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-20 bg-forest-950/40 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-forest-950 px-4 py-6 text-forest-100 transition-transform duration-200 md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-amber-500 p-2 text-forest-950">
              <Leaf className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-xl font-semibold text-white">AgriSense</p>
              <p className="text-[10px] uppercase tracking-widest text-forest-100/60">Decision support</p>
            </div>
          </div>
          <button type="button" className="md:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-8 max-h-[calc(100vh-11rem)] space-y-1 overflow-y-auto pr-1" aria-label="Main navigation">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  isActive
                    ? 'bg-forest-800 font-semibold text-white'
                    : 'text-forest-100/75 hover:bg-forest-900 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto rounded-xl border border-forest-100/10 bg-forest-900/70 p-3 text-xs text-forest-100/70">
          Classification from historical dataset labels. Model probability is not measured
          crop survival, yield or profit.
        </div>
      </aside>

      <div className="md:pl-64">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-forest-900/10 bg-cream/90 px-4 py-3 backdrop-blur md:px-8">
          <button
            type="button"
            className="btn-ghost px-2 py-2 md:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-lg font-semibold text-forest-950 md:text-xl">{title}</h1>
            <p className="text-[11px] text-forest-800/60">
              Soil + weather classification · stability and support checks
            </p>
          </div>
          <div className="ml-auto hidden rounded-full border border-forest-600/20 bg-white px-3 py-1 text-xs text-forest-800 sm:block">
            ML · FastAPI · React
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
