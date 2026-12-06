import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { FlaskConical, HelpCircle, History, Leaf, LogIn, LogOut, MapPin, Menu, ShieldAlert, Sprout, UserPlus, X, } from 'lucide-react';
import { LanguageSelector } from './LanguageSelector';
import { useI18n } from '../i18n';
import { useAuth } from '../state/AuthContext';
const NAV = [
    { to: '/', key: 'Dashboard', icon: Leaf, end: true },
    { to: '/recommend', key: 'Crop recommendation', icon: Sprout, end: false },
    { to: '/location', key: 'Find crops by area', icon: MapPin, end: false },
    { to: '/fertilizer', key: 'Fertilizer guidance', icon: FlaskConical, end: false },
    { to: '/guidance', key: 'When to abstain', icon: ShieldAlert, end: false },
    { to: '/help', key: 'How to use', icon: HelpCircle, end: false },
    { to: '/history', key: 'My history', icon: History, end: false, auth: true },
];
const TITLES = {
    '/': 'Dashboard',
    '/recommend': 'Crop recommendation',
    '/history': 'My history',
    '/login': 'Login',
    '/register': 'Register',
    '/location': 'Find crops by area',
    '/fertilizer': 'Fertilizer guidance',
    '/guidance': 'When to abstain',
    '/help': 'How to use',
};
export function Layout() {
    const [open, setOpen] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();
    const { t } = useI18n();
    const { user, logout } = useAuth();
    const title = location.pathname.startsWith('/crops/')
        ? t('Crop details')
        : t(TITLES[location.pathname] ?? 'AgriSense');
    const onLogout = async () => {
        await logout();
        setOpen(false);
        navigate('/', { replace: true });
    };
    const visibleNav = NAV.filter((item) => !('auth' in item && item.auth && !user));
    return (<div className="min-h-screen">
      <div className="no-print border-b border-forest-900/10 bg-forest-950 text-forest-100">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2 text-[11px] md:px-8">
          <div className="flex items-center gap-3">
            <span className="h-1.5 w-1.5 rounded-full bg-clay-500" aria-hidden="true"/>
            {t('Historical-label classifier · decision gates selected on validation · not field-trial evidence')}
          </div>
          <div className="flex items-center gap-3">
            {user ? (<>
                <span className="hidden sm:inline">{t('Signed in as')} {user.name}</span>
                <button type="button" className="underline" onClick={onLogout}>{t('Logout')}</button>
              </>) : (<Link to="/login" className="underline">{t('Login')}</Link>)}
          </div>
        </div>
      </div>

      <header className="no-print sticky top-0 z-30 border-b border-forest-900/10 bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 md:px-8 lg:justify-between">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5" onClick={() => setOpen(false)}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-forest-800 text-parchment">
              <Leaf className="h-5 w-5" aria-hidden="true"/>
            </span>
            <span className="hidden sm:block">
              <span className="block font-display text-lg font-semibold leading-none text-forest-950">AgriSense</span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-forest-600">
                {t('Crop evidence')}
              </span>
            </span>
          </NavLink>

          <nav className="hidden items-center gap-1.5 lg:flex" aria-label={t('Main navigation')}>
            {visibleNav.map(({ to, key, icon: Icon, end }) => (<NavLink key={to} to={to} end={end} className={({ isActive }) => `flex items-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-medium transition-colors ${isActive
                ? 'bg-forest-800 text-white'
                : 'text-forest-800/75 hover:bg-forest-100 hover:text-forest-950'}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true"/>
                {t(key)}
              </NavLink>))}
          </nav>

          <div className="hidden items-center gap-1.5 lg:flex">
            <LanguageSelector />
            {user ? (<button type="button" className="btn-secondary px-3 py-2 text-xs" onClick={onLogout}>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true"/> {t('Logout')}
              </button>) : (<>
                <NavLink to="/login" className="btn-secondary px-3 py-2 text-xs">
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true"/> {t('Login')}
                </NavLink>
                <NavLink to="/register" className="btn-primary px-3 py-2 text-xs">
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true"/> {t('Register')}
                </NavLink>
              </>)}
          </div>

          <div className="ml-auto lg:hidden">
            <LanguageSelector compact/>
          </div>

          <button type="button" className="btn-secondary ml-auto px-2.5 py-2 lg:hidden" onClick={() => setOpen(true)} aria-label={t('Open navigation')}>
            <Menu className="h-5 w-5" aria-hidden="true"/>
          </button>
        </div>
      </header>

      {open && (<button type="button" aria-label={t('Close navigation')} className="no-print fixed inset-0 z-40 bg-forest-950/45 lg:hidden" onClick={() => setOpen(false)}/>)}

      <aside className={`no-print fixed inset-y-0 left-0 z-50 w-[min(320px,86vw)] bg-forest-950 px-5 py-6 text-forest-100 transition-transform lg:hidden ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between">
          <p className="font-display text-lg font-semibold text-white">{t('Analyses')}</p>
          <button type="button" onClick={() => setOpen(false)} aria-label={t('Close menu')}>
            <X className="h-5 w-5" aria-hidden="true"/>
          </button>
        </div>
        <nav className="mt-6 space-y-1" aria-label={t('Mobile navigation')}>
          {visibleNav.map(({ to, key, icon: Icon, end }) => (<NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${isActive ? 'bg-forest-800 text-white' : 'text-forest-100/75 hover:bg-forest-900'}`}>
              <Icon className="h-4 w-4" aria-hidden="true"/>
              {t(key)}
            </NavLink>))}
        </nav>
        <div className="mt-6 border-t border-forest-100/15 pt-4">
          {user ? (<button type="button" className="btn-secondary w-full justify-center bg-white/10 text-white" onClick={onLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true"/> {t('Logout')}
            </button>) : (<div className="grid gap-2">
              <NavLink to="/login" onClick={() => setOpen(false)} className="btn-secondary justify-center bg-white/10 text-white">
                <LogIn className="h-4 w-4" aria-hidden="true"/> {t('Login')}
              </NavLink>
              <NavLink to="/register" onClick={() => setOpen(false)} className="btn-primary justify-center">
                <UserPlus className="h-4 w-4" aria-hidden="true"/> {t('Register')}
              </NavLink>
            </div>)}
        </div>
      </aside>

      <main className="mx-auto max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">AgriSense / {title}</p>
            <h1 className="mt-1 font-display text-[28px] font-semibold tracking-tight text-forest-950 md:text-[34px]">
              {title}
            </h1>
          </div>
          <p className="max-w-xl text-xs leading-relaxed text-forest-800/60">
            {t('Every figure on this site comes from the saved model, the supplied dataset profile, or the documented decision rules. No simulated result is presented as ground truth.')}
          </p>
        </div>
        <Outlet />
      </main>

      <footer className="no-print border-t border-forest-900/10 bg-[#ece7da] px-4 py-5 text-xs text-forest-800/70 md:px-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <span>{t('Model probability ≠ measured crop suitability, yield, or profit.')}</span>
          <span>{t('Crop Recommendation Dataset · historical labels · validation-selected gates')}</span>
        </div>
      </footer>
    </div>);
}
