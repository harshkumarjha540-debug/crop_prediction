import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useAnalysis } from '../state/AnalysisContext';
import { FEATURE_KEYS, formatMeasurement, outOfObservedRange, validateFeatureValues } from '../lib/validation';
import { useI18n } from '../i18n';
const STEPS = {
    N: '1',
    P: '1',
    K: '1',
    temperature: '0.1',
    humidity: '0.1',
    ph: '0.01',
    rainfall: '0.1',
};
function toText(values) {
    return FEATURE_KEYS.reduce((acc, key) => {
        acc[key] = Number.isFinite(values[key]) ? String(values[key]) : '';
        return acc;
    }, {});
}
export function FeatureForm({ values, onChange, disabled = false, showReset = true, }) {
    const { metadata, resetFeatures } = useAnalysis();
    const { t, feature } = useI18n();
    const [text, setText] = useState(() => toText(values));
    useEffect(() => {
        if (metadata?.example_input && FEATURE_KEYS.every((key) => text[key] === '')) {
            setText(toText(metadata.example_input));
        }
    }, [metadata, text]);
    const parsed = useMemo(() => FEATURE_KEYS.reduce((acc, key) => {
        const raw = text[key].trim();
        acc[key] = raw === '' ? Number.NaN : Number(raw);
        return acc;
    }, {}), [text]);
    const { errors } = validateFeatureValues(parsed, metadata);
    const unusual = outOfObservedRange(parsed, metadata);
    const translateError = (error) => {
        if (error === 'Measurement is required.')
            return t('Measurement is required.');
        if (error === 'Enter a finite numeric value.')
            return t('Enter a finite numeric value.');
        const atLeast = /^Must be at least (.*)\.$/.exec(error);
        if (atLeast)
            return t('Must be at least {low}.', { low: atLeast[1] });
        const atMost = /^Must be at most (.*)\.$/.exec(error);
        if (atMost)
            return t('Must be at most {high}.', { high: atMost[1] });
        return error;
    };
    const update = (key, raw) => {
        setText((current) => ({ ...current, [key]: raw }));
        const next = { ...parsed, [key]: raw.trim() === '' ? Number.NaN : Number(raw) };
        onChange(next);
    };
    const handleReset = () => {
        resetFeatures();
        if (metadata?.example_input)
            setText(toText(metadata.example_input));
    };
    return (<div>
      {showReset && (<div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-forest-800/65">
            {t('Enter the seven measurements used by the trained model. Values outside the observed dataset range are accepted but flagged as unfamiliar.')}
          </p>
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={handleReset} disabled={disabled}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true"/> {t('Use dataset example')}
          </button>
        </div>)}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {FEATURE_KEYS.map((key) => {
            const meta = metadata?.feature_meta[key];
            const label = feature(key);
            const unit = meta?.unit ?? '';
            const bounds = metadata?.physical_bounds[key];
            const range = metadata?.dataset.profile.feature_ranges[key];
            const position = range && Number.isFinite(parsed[key])
                ? Math.min(1, Math.max(0, (parsed[key] - range[0]) / (range[1] - range[0] || 1)))
                : 0;
            return (<div key={key} className="rounded-2xl border border-forest-900/10 bg-white p-3.5">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <label htmlFor={`feature-${key}`} className="text-sm font-semibold text-forest-950">
                  {label}
                </label>
                <span className="text-[11px] text-forest-800/55">{unit || key}</span>
              </div>
              <input id={`feature-${key}`} aria-label={`${label} numeric input`} aria-invalid={Boolean(errors[key])} aria-describedby={`hint-${key}`} className="field-input font-medium tabular-nums" type="number" step={STEPS[key]} min={bounds?.[0] ?? undefined} max={bounds?.[1] ?? undefined} value={text[key]} onChange={(event) => update(key, event.target.value)} disabled={disabled}/>
              <p id={`hint-${key}`} className="mt-2 text-[11px] leading-snug text-forest-800/55">
                {errors[key] ? (<span className="text-red-800">{translateError(errors[key])}</span>) : range ? (t(unusual.includes(key) ? 'Observed {low}–{high} · outside observed' : 'Observed {low}–{high}', {
                    low: formatMeasurement(range[0], 1),
                    high: formatMeasurement(range[1], 1),
                })) : (t('Physical value'))}
              </p>
              {range && (<div className="meter-track mt-2 h-1.5" aria-hidden="true">
                  <div className="meter-fill" style={{ width: `${position * 100}%` }}/>
                </div>)}
            </div>);
        })}
      </div>

      {Object.keys(errors).length > 0 && (<p role="alert" className="mt-3 text-xs font-medium text-red-800">
          {t('Resolve {count} invalid {noun} before running an analysis.', {
                count: Object.keys(errors).length,
                noun: Object.keys(errors).length === 1 ? t('field') : t('fields'),
            })}
        </p>)}
    </div>);
}
