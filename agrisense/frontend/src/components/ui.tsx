import type { ReactNode } from 'react';
import { AlertTriangle, Info, LoaderCircle, RefreshCw, ServerOff } from 'lucide-react';

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-lg font-semibold text-forest-950">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm text-forest-800/70">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? 'border-amber-500/40 bg-amber-100/50' : 'border-forest-900/10 bg-white'}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-forest-800/60">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold text-forest-950">{value}</p>
      {hint && <p className="mt-1 text-xs text-forest-800/60">{hint}</p>}
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  recommendation_available: 'bg-forest-100 text-forest-800',
  caution: 'bg-amber-100 text-amber-700',
  abstain: 'bg-red-100 text-red-700',
};

const STATUS_TEXT: Record<string, string> = {
  recommendation_available: 'Recommendation available',
  caution: 'Use caution',
  abstain: 'Abstaining',
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span className={`chip ${STATUS_STYLE[status] ?? 'bg-slate-100 text-slate-700'}`}>
      {STATUS_TEXT[status] ?? status}
    </span>
  );
}

export function Loading({ label = 'Loading real results…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-forest-100/60 px-4 py-6 text-sm text-forest-800">
      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  modelMissing = false,
}: {
  message: string;
  onRetry?: () => void;
  modelMissing?: boolean;
}) {
  const Icon = modelMissing ? ServerOff : AlertTriangle;
  return (
    <div className="rounded-2xl border border-red-900/15 bg-red-50 p-5 text-sm text-red-900">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">{modelMissing ? 'Model not trained' : 'Backend error'}</p>
          <p className="mt-1">{message}</p>
          {modelMissing && (
            <p className="mt-2 font-mono text-xs">python -m ml.train</p>
          )}
          {onRetry && (
            <button type="button" className="btn-ghost mt-3" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Note({
  kind = 'info',
  children,
}: {
  kind?: 'info' | 'warn';
  children: ReactNode;
}) {
  const warn = kind === 'warn';
  return (
    <div
      className={`flex gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
        warn ? 'border-amber-500/30 bg-amber-100/60 text-amber-900' : 'border-forest-600/20 bg-forest-100/70 text-forest-900'
      }`}
    >
      {warn ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <div>{children}</div>
    </div>
  );
}

export const formatPercent = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : `${(value * 100).toFixed(digits)}%`;

export const formatNumber = (value: number | null | undefined, digits = 3) =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(digits);
