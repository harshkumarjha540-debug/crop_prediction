import { AlertCircle, CircleCheck, Clock3, Info, LoaderCircle, RefreshCw, ServerOff } from 'lucide-react';
import { useI18n } from '../i18n';
export function Surface({ title, kicker, description, action, children, className = '', }) {
    return (<section className={`surface p-5 md:p-6 ${className}`}>
      {(title || kicker || action) && (<div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {kicker && <p className="eyebrow mb-1.5">{kicker}</p>}
            {title && <h2 className="font-display text-xl font-semibold text-forest-950 md:text-[22px]">{title}</h2>}
            {description && <div className="mt-1.5 text-sm leading-relaxed text-forest-800/70">{description}</div>}
          </div>
          {action}
        </div>)}
      {children}
    </section>);
}
export function Stat({ label, value, hint, tone = 'default' }) {
    const toneClass = tone === 'accent'
        ? 'border-clay-500/35 bg-clay-100/60'
        : tone === 'muted'
            ? 'border-forest-900/[0.08] bg-[#faf7ee]'
            : 'border-forest-900/10 bg-white';
    return (<div className={`rounded-2xl border px-4 py-3.5 ${toneClass}`}>
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-display text-[26px] leading-tight font-semibold text-forest-950">{value}</p>
      {hint && <div className="mt-1 text-xs leading-relaxed text-forest-800/65">{hint}</div>}
    </div>);
}
const STATUS_STYLE = {
    recommendation_available: 'bg-forest-100 text-forest-800 border border-forest-600/20',
    caution: 'bg-clay-100 text-clay-700 border border-clay-500/30',
    abstain: 'bg-red-50 text-red-800 border border-red-700/25',
};
const STATUS_TEXT = {
    recommendation_available: 'Recommendation available',
    caution: 'Use caution',
    abstain: 'Abstaining',
};
export function StatusPill({ status }) {
    const { t } = useI18n();
    return (<span className={`pill ${STATUS_STYLE[status] ?? 'border border-forest-900/10 bg-forest-50 text-forest-800'}`}>
      {t(STATUS_TEXT[status] ?? status.replace(/_/g, ' '))}
    </span>);
}
export function Loading({ label = 'Loading real results…', rows = 3 }) {
    const { t } = useI18n();
    return (<div role="status" aria-live="polite" className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-forest-700">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true"/>
        {t(label)}
      </div>
      {Array.from({ length: rows }).map((_, index) => (<div key={index} className="skeleton h-9 rounded-xl"/>))}
    </div>);
}
export function ErrorState({ error, message, onRetry, }) {
    const { t } = useI18n();
    const detail = message ?? error?.detail ?? 'Something went wrong while loading this result.';
    // A 503 can also mean bundled location data or weather is unavailable, so only
    // show the training command when the backend explicitly reports a missing model.
    const modelMissing = error?.status === 503 && /trained model|ml\.train/i.test(`${error.detail ?? ''} ${message ?? ''}`);
    const Icon = modelMissing ? ServerOff : AlertCircle;
    return (<div role="alert" className="rounded-2xl border border-red-700/20 bg-red-50/80 p-5">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-red-800" aria-hidden="true"/>
        <div className="min-w-0">
          <p className="font-semibold text-red-900">
            {modelMissing ? t('Model not trained') : t('Unable to load result')}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-red-900/85">{t(detail)}</p>
          {modelMissing && (<p className="mt-2 font-mono text-xs text-red-900/75">{t('python -m ml.train')}</p>)}
          {onRetry && (<button type="button" className="btn-secondary mt-3" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true"/> {t('Retry')}
            </button>)}
        </div>
      </div>
    </div>);
}
export function Note({ kind = 'info', children, }) {
    const config = {
        info: {
            className: 'border-forest-600/20 bg-forest-50 text-forest-900',
            Icon: Info,
        },
        warn: {
            className: 'border-clay-500/35 bg-clay-100/70 text-clay-700',
            Icon: AlertCircle,
        },
        success: {
            className: 'border-forest-600/25 bg-forest-100/70 text-forest-900',
            Icon: CircleCheck,
        },
    }[kind];
    return (<div className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${config.className}`}>
      <config.Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>
      <div>{children}</div>
    </div>);
}
export function EmptyState({ title, description, action, }) {
    return (<div className="surface-muted flex min-h-[220px] flex-col items-center justify-center px-6 py-10 text-center">
      <span className="mb-3 rounded-full bg-forest-100 p-3 text-forest-700">
        <Clock3 className="h-5 w-5" aria-hidden="true"/>
      </span>
      <p className="font-display text-lg font-semibold text-forest-950">{title}</p>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-forest-800/70">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>);
}
export function Meter({ value, tone = 'forest' }) {
    const safe = value !== null && value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    const fill = tone === 'clay' ? 'bg-clay-500' : tone === 'red' ? 'bg-red-700' : 'bg-forest-600';
    return (<div className="meter-track" aria-hidden="true">
      <div className={`meter-fill ${fill}`} style={{ width: `${safe * 100}%` }}/>
    </div>);
}
export const formatPercent = (value, digits = 1) => value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : `${(value * 100).toFixed(digits)}%`;
export const formatNumber = (value, digits = 2) => value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(digits);
