import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../state/AuthContext';
import { useI18n } from '../i18n';
function readNext(search) {
    const params = new URLSearchParams(search);
    const next = params.get('next');
    if (!next || !next.startsWith('/'))
        return '/recommend';
    return next;
}
export function LoginPage() {
    const { login, authError } = useAuth();
    const { t } = useI18n();
    const navigate = useNavigate();
    const location = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    const onSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
            await login(email, password);
            navigate(readNext(location.search), { replace: true });
        }
        catch (err) {
            setError(err instanceof Error ? err.message : t('Login failed.'));
        }
        finally {
            setSubmitting(false);
        }
    };
    return (<div className="mx-auto max-w-lg">
      <section className="surface p-6 md:p-8">
        <p className="eyebrow">{t('Account')}</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-forest-950">{t('Log in')}</h2>
        <p className="mt-2 text-sm text-forest-800/70">
          {t('Sign in to submit crop recommendations and view your saved history.')}
        </p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="eyebrow mb-2 block" htmlFor="login-email">{t('Email')}</label>
            <input id="login-email" type="email" required className="field-input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email"/>
          </div>
          <div>
            <label className="eyebrow mb-2 block" htmlFor="login-password">{t('Password')}</label>
            <input id="login-password" type="password" required className="field-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"/>
          </div>

          {(error || authError) && (<p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
              {error || authError?.detail}
            </p>)}

          <button type="submit" className="btn-primary w-full" disabled={submitting}>
            {submitting ? t('Signing in…') : t('Log in')}
          </button>
        </form>

        <p className="mt-5 text-sm text-forest-800/75">
          {t('New here?')}{' '}
          <Link className="font-semibold text-forest-800 underline" to="/register">
            {t('Create an account')}
          </Link>
        </p>
      </section>
    </div>);
}
