import { useEffect, useState } from 'react';
import { Lock, Search, Unlock } from 'lucide-react';
import { api } from '../api';
import { FeatureForm } from '../components/FeatureForm';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import { FEATURE_KEYS, validateFeatureValues } from '../lib/validation';
import type { FeatureKey, FeatureValues, TargetSearchResponse } from '../types';

export function TargetExplorerPage() {
  const meta = useAsync(api.metadata);
  const [values, setValues] = useState<FeatureValues | null>(null);
  const [target, setTarget] = useState('');
  const [locked, setLocked] = useState<FeatureKey[]>([]);
  const [maxEvaluations, setMaxEvaluations] = useState(120);
  const [result, setResult] = useState<TargetSearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ status: number; detail: string } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (meta.data?.example_input) {
      setValues({ ...meta.data.example_input });
      setTarget((current) => current || meta.data?.classes[0] || '');
    }
  }, [meta.data]);

  if (meta.loading) return <Loading label="Loading crops, units and training ranges…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  if (!meta.data || !values) return null;

  const run = async () => {
    const problem = validateFeatureValues(values);
    setValidationError(problem);
    if (problem) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.targetSearch(values, target, locked, maxEvaluations, 42));
    } catch (err) {
      const detail =
        err && typeof err === 'object' && 'detail' in err ? String((err as { detail: unknown }).detail) : 'Search failed.';
      const status =
        err && typeof err === 'object' && 'status' in err ? Number((err as { status: unknown }).status) : 0;
      setError({ status, detail });
    } finally {
      setBusy(false);
    }
  };

  const toggleLock = (feature: FeatureKey) => {
    setLocked((current) =>
      current.includes(feature) ? current.filter((item) => item !== feature) : [...current, feature],
    );
  };

  return (
    <div className="space-y-6">
      <Note>
        <strong>Model experiment:</strong> ask which measured conditions would make the saved model
        predict a chosen crop. This is <em>not</em> fertilizer, farming or field-management advice.
      </Note>

      <Card title="Starting measurements" subtitle="The search only changes unlocked measurements, inside training-observed and physically valid ranges.">
        <FeatureForm
          values={values}
          onChange={(next) => { setValues(next); setValidationError(null); }}
          metadata={meta.data}
          onReset={() => setValues({ ...meta.data!.example_input ?? values })}
          onExample={() => setValues({ ...meta.data!.example_input ?? values })}
          disabled={busy}
        />
      </Card>

      <Card title="Search settings" subtitle="Bounded search; fewer evaluations finish faster.">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Target crop</span>
            <select className="input" value={target} onChange={(event) => setTarget(event.target.value)} disabled={busy}>
              {meta.data.classes.map((crop) => <option key={crop} value={crop}>{crop}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Maximum evaluations (1–300)</span>
            <input
              className="input"
              type="number"
              min={1}
              max={300}
              value={maxEvaluations}
              onChange={(event) => setMaxEvaluations(Number(event.target.value))}
              disabled={busy}
            />
          </label>
          <div className="text-sm">
            <p className="mb-1 font-semibold text-forest-800">Locked measurements</p>
            <div className="flex flex-wrap gap-2">
              {FEATURE_KEYS.map((feature) => (
                <button
                  key={feature}
                  type="button"
                  onClick={() => toggleLock(feature)}
                  disabled={busy}
                  aria-pressed={locked.includes(feature)}
                  className={`chip border ${locked.includes(feature) ? 'border-amber-500/50 bg-amber-100 text-amber-900' : 'border-forest-900/15 bg-white text-forest-800'}`}
                >
                  {locked.includes(feature) ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Unlock className="h-3 w-3" aria-hidden="true" />}
                  {feature}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void run()}
            disabled={busy || !target || maxEvaluations < 1 || maxEvaluations > 300}
          >
            <Search className="h-4 w-4" aria-hidden="true" /> {busy ? 'Searching bounded inputs…' : 'Find target conditions'}
          </button>
        </div>
        {validationError && <p className="mt-3 text-sm font-medium text-red-700" role="alert">{validationError}</p>}
        {error && <div className="mt-4"><ErrorState message={error.detail} modelMissing={error.status === 503} /></div>}
      </Card>

      {busy && <Loading label="Evaluating candidates with the real model, support detector and abstention gates…" />}

      {result && !busy && (
        <div aria-live="polite" className="space-y-6">
          <Card
            title={result.status === 'found' ? `Found conditions for ${result.target_crop}` : `No supported ${result.target_crop} conditions found`}
            subtitle={`${result.search.evaluations} of ${result.search.max_evaluations} allowed evaluations used · seed ${result.search.seed}`}
            action={<StatusPill status={result.prediction?.decision_status ?? 'abstain'} />}
          >
            <p className="text-sm text-forest-900">{result.explanation}</p>
            <p className="mt-2 text-xs text-forest-800/60">{result.disclaimer}</p>
          </Card>

          {result.proposed && (
            <>
              <Card title="Original vs proposed" subtitle="Side-by-side measurements; locked values never changed">
                <div className="overflow-x-auto">
                  <table className="table-base min-w-[640px]">
                    <thead>
                      <tr>
                        <th>Measurement</th>
                        <th>Original</th>
                        <th>Proposed</th>
                        <th>Change</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {FEATURE_KEYS.map((feature) => {
                        const change = result.change?.changed_features.find((item) => item.feature === feature);
                        return (
                          <tr key={feature} className={change ? 'bg-amber-100/30' : ''}>
                            <td className="font-semibold">{feature}</td>
                            <td className="font-mono">{formatNumber(result.original[feature], 3)}</td>
                            <td className="font-mono">{formatNumber(result.proposed![feature], 3)}</td>
                            <td className="font-mono">{change ? `${change.delta > 0 ? '+' : ''}${formatNumber(change.delta, 3)}` : 'no change'}</td>
                            <td>{locked.includes(feature) ? 'Locked' : change ? 'Changed' : 'Unchanged'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <p className="text-sm"><strong>{result.change?.changed_feature_count ?? 0}</strong> measurements changed</p>
                  <p className="text-sm"><strong>{formatNumber(result.change?.scaled_distance)}</strong> scaled distance found</p>
                  <p className="text-sm"><strong>{formatPercent(result.change?.proposed_prediction?.target_probability)}</strong> model probability for {result.target_crop}</p>
                </div>
                <div className="mt-3"><Note kind="warn">This is the smallest change <strong>found by this finite search</strong>, not the mathematically smallest possible change.</Note></div>
              </Card>

              {result.prediction && (
                <Card title="Existing prediction checks on the proposed input" subtitle="The same model, support detector and abstention policy used by the prediction form">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusPill status={result.prediction.decision_status} />
                    <span className="text-sm capitalize font-semibold">{result.prediction.recommended_crop ?? 'No trusted recommendation'}</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {result.prediction.candidates.slice(0, 3).map((candidate) => (
                      <div key={candidate.crop} className="flex justify-between text-sm">
                        <span className="capitalize">{candidate.rank}. {candidate.crop}</span>
                        <span className="font-mono">{formatPercent(candidate.probability)}</span>
                      </div>
                    ))}
                  </div>
                  {result.prediction.warnings.length > 0 && (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-800">
                      {result.prediction.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                    </ul>
                  )}
                </Card>
              )}
            </>
          )}

          {result.status === 'no_supported_result' && (
            <Card title="What happened" subtitle="No fabricated result is shown">
              {result.best_attempt ? (
                <div className="space-y-2 text-sm text-forest-900">
                  <p>Best target-model probability observed: <strong>{formatPercent(result.best_attempt.target_probability)}</strong>.</p>
                  <p>Best observed top crop: <strong className="capitalize">{result.best_attempt.top_crop}</strong>; support: {result.best_attempt.supported ? 'supported' : 'not supported'}.</p>
                  {result.best_attempt.warnings.map((warning) => <p key={warning} className="text-amber-800">• {warning}</p>)}
                </div>
              ) : (
                <p className="text-sm text-forest-800/70">No candidate reached the target crop within the search budget.</p>
              )}
              <div className="mt-4"><Note kind="warn">Try unlocking a measurement or increasing the evaluation budget. A failed search is not evidence that the crop is unsuitable in the field.</Note></div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
