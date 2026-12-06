import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../state/AuthContext';
import { useI18n } from '../i18n';
export function RegisterPage() {
    const { register, authError } = useAuth();
    const { t } = useI18n();
    const navigate = useNavigate();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    const onSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
            await register(name, email, password);
            navigate('/recommend', { replace: true });
        }
        catch (err) {
            setError(err instanceof Error ? err.message : t('Registration failed.'));
        }
        finally {
            setSubmitting(false);
        }
    };
    return (<div className="mx-auto max-w-lg">
      <section className="surface p-6 md:p-8">
        <p className="eyebrow">{t('Account')}</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-forest-950">{t('Create an account')}</h2>
        <p className="mt-2 text-sm text-forest-800/70">
          {t('Register to submit recommendations and keep a personal history tied to your account.')}
        </p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="eyebrow mb-2 block" htmlFor="register-name">{t('Full name')}</label>
            <input id="register-name" type="text" required minLength={2} className="field-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name"/>
          </div>
          <div>
            <label className="eyebrow mb-2 block" htmlFor="register-email">{t('Email')}</label>
            <input id="register-email" type="email" required className="field-input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email"/>
          </div>
          <div>
            <label className="eyebrow mb-2 block" htmlFor="register-password">{t('Password')}</label>
            <input id="register-password" type="password" required minLength={8} className="field-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"/>
            <p className="mt-1 text-xs text-forest-800/60">{t('Use at least 8 characters.')}</p>
          </div>

          {(error || authError) && (<p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
              {error || authError?.detail}
            </p>)}

          <button type="submit" className="btn-primary w-full" disabled={submitting}>
            {submitting ? t('Creating account…') : t('Register')}
          </button>
        </form>

        <p className="mt-5 text-sm text-forest-800/75">
          {t('Already have an account?')}{' '}
          <Link className="font-semibold text-forest-800 underline" to="/login">
            {t('Log in')}
          </Link>
        </p>
      </section>
    </div>);
}
