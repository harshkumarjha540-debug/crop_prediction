import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Play, ScanSearch } from 'lucide-react';
import { api } from '../api';
import { FeatureForm } from '../components/FeatureForm';
import { Card, ErrorState, Loading, Note, Stat, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import { FEATURE_KEYS, validateFeatureValues } from '../lib/validation';
import type { FeatureKey, FeatureValues, MeasurementCheckResponse, MeasurementRange } from '../types';

function defaultRange(feature: FeatureKey, value: number, metaRanges: Record<string, [number, number]> | undefined): MeasurementRange {
  const span = metaRanges?.[feature] ? metaRanges[feature][1] - metaRanges[feature][0] : Math.max(Math.abs(value) * 0.1, 1);
  const half = Math.max(span * 0.05, feature === 'ph' ? 0.1 : 0.5);
  const lower = feature === 'temperature' ? value - half : Math.max(0, value - half);
  const upper = feature === 'humidity' ? Math.min(100, value + half) : feature === 'ph' ? Math.min(14, value + half) : value + half;
  return { feature, lower: Number(lower.toFixed(3)), upper: Number(upper.toFixed(3)) };
}

export function MeasurementCheckPage() {
  const meta = useAsync(api.metadata);
  const [values, setValues] = useState<FeatureValues | null>(null);
  const [ranges, setRanges] = useState<MeasurementRange[]>([]);
  const [simulations, setSimulations] = useState(120);
  const [result, setResult] = useState<MeasurementCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ status: number; detail: string } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!meta.data?.example_input) return;
    const example = meta.data.example_input;
    setValues({ ...example });
    setRanges(FEATURE_KEYS.map((feature) => defaultRange(feature, example[feature], meta.data?.dataset.profile.feature_ranges)));
  }, [meta.data]);

  if (meta.loading) return <Loading label="Loading measurement units and training ranges…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  if (!meta.data || !values) return null;
  const metadata = meta.data;

  const updateRange = (feature: FeatureKey, side: 'lower' | 'upper', value: number) => {
    setRanges((current) => current.map((range) => (range.feature === feature ? { ...range, [side]: value } : range)));
  };

  const run = async () => {
    const problem = validateFeatureValues(values);
    const badRange = ranges.find((range) => !Number.isFinite(range.lower) || !Number.isFinite(range.upper) || range.lower > range.upper);
    const message = problem ?? (badRange ? `${badRange.feature}: lower bound must not exceed upper bound.` : null) ?? (ranges.length === 0 ? 'Select at least one measurement.' : null);
    setValidationError(message);
    if (message) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.measurementCheck(values, ranges, simulations, 42));
    } catch (err) {
      const detail = err && typeof err === 'object' && 'detail' in err ? String((err as { detail: unknown }).detail) : 'Sensitivity experiment failed.';
      const status = err && typeof err === 'object' && 'status' in err ? Number((err as { status: unknown }).status) : 0;
      setError({ status, detail });
    } finally {
      setBusy(false);
    }
  };

  const chartData = (result?.effects ?? []).map((effect) => ({
    feature: effect.feature,
    switch: effect.switch_fraction,
  }));

  return (
    <div className="space-y-6">
      <Note>
        <ScanSearch className="mr-1 inline h-4 w-4" aria-hidden="true" />
        Enter the range you believe each measurement could occupy. The existing robustness engine
        samples inside those ranges and the real model is rerun. Sensitivity is <strong>not</strong>{' '}
        a guarantee that remeasuring will improve accuracy. This local ranking is separate from
        the global Feature Importance page.
      </Note>

      <Card title="Starting input" subtitle="Ranges are offsets around this input, clipped only by physical measurement limits.">
        <FeatureForm
          values={values}
          onChange={(next) => { setValues(next); setValidationError(null); }}
          metadata={meta.data}
          onReset={() => setValues({ ...meta.data!.example_input ?? values })}
          onExample={() => setValues({ ...meta.data!.example_input ?? values })}
          disabled={busy}
        />
      </Card>

      <Card title="Uncertainty ranges" subtitle="Lower and upper values in the same documented units shown in the form.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_KEYS.map((feature) => {
            const range = ranges.find((item) => item.feature === feature);
            const featureMeta = metadata.feature_meta[feature];
            return (
              <fieldset key={feature} className="rounded-xl border border-forest-900/10 bg-white p-3">
                <legend className="px-1 text-sm font-semibold text-forest-900">{featureMeta.label} <span className="text-xs font-normal text-forest-800/60">({featureMeta.unit})</span></legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="text-xs text-forest-800">
                    Lower
                    <input
                      type="number"
                      className="input mt-1"
                      value={range?.lower ?? ''}
                      disabled={busy}
                      onChange={(event) => updateRange(feature, 'lower', Number(event.target.value))}
                      aria-label={`${featureMeta.label} lower uncertainty bound`}
                    />
                  </label>
                  <label className="text-xs text-forest-800">
                    Upper
                    <input
                      type="number"
                      className="input mt-1"
                      value={range?.upper ?? ''}
                      disabled={busy}
                      onChange={(event) => updateRange(feature, 'upper', Number(event.target.value))}
                      aria-label={`${featureMeta.label} upper uncertainty bound`}
                    />
                  </label>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="mr-2 font-semibold text-forest-800">Samples per measurement (1–500)</span>
            <input className="input w-28" type="number" min={1} max={500} value={simulations} onChange={(event) => setSimulations(Number(event.target.value))} disabled={busy} />
          </label>
          <button type="button" className="btn-primary" onClick={() => void run()} disabled={busy || simulations < 1 || simulations > 500}>
            <Play className="h-4 w-4" aria-hidden="true" /> {busy ? 'Evaluating ranges…' : 'Check measurements'}
          </button>
        </div>
        {validationError && <p className="mt-3 text-sm font-medium text-red-700" role="alert">{validationError}</p>}
        {error && <div className="mt-4"><ErrorState message={error.detail} modelMissing={error.status === 503} /></div>}
      </Card>

      {busy && <Loading label="Running bounded samples through the real model and support detector…" />}

      {result && !busy && (
        <div aria-live="polite" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Base model top crop" value={<span className="capitalize">{result.base_crop}</span>} hint={`Top model probability ${formatPercent(result.base_probability)}`} accent />
            <Stat label="Samples evaluated" value={result.total_evaluated_samples} hint={`${result.settings.n_simulations_per_measurement} per measurement · seed ${result.settings.seed}`} />
            <Stat label="Most influential in this run" value={<span className="capitalize">{result.effects[0]?.feature ?? '—'}</span>} hint="Ranked by observed crop switches" />
          </div>

          <Card title="Plain-language reading" subtitle="Based only on this bounded experiment">
            <p className="text-base font-medium text-forest-950">{result.explanation}</p>
            <div className="mt-3"><Note kind="warn">{result.disclaimer}</Note></div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Observed effect by measurement" subtitle="Share of samples where the model's top crop changed">
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
                    <XAxis type="number" domain={[0, 1]} tickFormatter={(value) => `${Math.round(value * 100)}%`} />
                    <YAxis type="category" dataKey="feature" width={90} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value: number) => formatPercent(value)} />
                    <Bar dataKey="switch" fill="#2f6b4f" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Experiment settings" subtitle="Everything needed to reproduce this run">
              <p className="text-sm text-forest-900"><strong>Method:</strong> {result.settings.method}</p>
              <p className="mt-1 text-sm text-forest-900"><strong>Limits:</strong> {result.settings.limits}</p>
              <p className="mt-1 text-sm text-forest-900"><strong>Samples:</strong> {result.settings.total_evaluated_samples} total, seed {result.settings.seed}</p>
              <div className="mt-3 overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>Measurement</th><th>Lower</th><th>Upper</th></tr></thead>
                  <tbody>
                    {FEATURE_KEYS.map((feature) => {
                      const range = ranges.find((item) => item.feature === feature);
                      return range ? (
                        <tr key={feature}><td>{feature}</td><td className="font-mono">{formatNumber(range.lower, 2)}</td><td className="font-mono">{formatNumber(range.upper, 2)}</td></tr>
                      ) : null;
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Detailed ranking" subtitle="All results come from the real backend">
            <div className="overflow-x-auto">
              <table className="table-base min-w-[760px]">
                <thead><tr><th>Rank</th><th>Measurement</th><th>Crop switches</th><th>Retention</th><th>Mean top-probability change</th><th>Unsupported samples</th><th>Samples</th></tr></thead>
                <tbody>
                  {result.effects.map((effect) => (
                    <tr key={effect.feature}>
                      <td>{effect.rank}</td>
                      <td className="font-semibold capitalize">{effect.feature}</td>
                      <td>{formatPercent(effect.switch_fraction)}</td>
                      <td>{formatPercent(effect.retention_fraction)}</td>
                      <td>{formatNumber(effect.mean_top_probability_change)}</td>
                      <td>{formatPercent(effect.unsupported_fraction)}</td>
                      <td>{effect.n_samples}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
