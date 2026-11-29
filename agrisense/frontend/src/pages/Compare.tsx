import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GitCompareArrows, Play, Save } from 'lucide-react';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import { addRerun, loadRecords, updateRecord, type FieldRecord } from '../lib/notebook';
import { FEATURE_KEYS, validateFeatureValues } from '../lib/validation';
import type { FeatureKey, FeatureValues, PredictionResponse } from '../types';

interface Comparison {
  record: FieldRecord;
  prediction: PredictionResponse;
}

export function ComparePage() {
  const meta = useAsync(api.metadata);
  const [searchParams] = useSearchParams();
  const [records, setRecords] = useState<FieldRecord[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparisons, setComparisons] = useState<Comparison[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<FeatureValues | null>(null);

  useEffect(() => {
    const all = loadRecords();
    setRecords(all);
    const fromQuery = (searchParams.get('ids') ?? '').split(',').filter(Boolean);
    setSelected(fromQuery.filter((id) => all.some((record) => record.id === id)).slice(0, 3));
  }, [searchParams]);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length < 3
          ? [...current, id]
          : current,
    );
  };

  const runComparison = async (overrides?: Record<string, FeatureValues>) => {
    const chosen = records.filter((record) => selected.includes(record.id));
    if (chosen.length < 2) { setError('Select at least two saved profiles.'); return; }
    setBusy(true);
    setError(null);
    try {
      const results = await Promise.all(
        chosen.map(async (record) => ({
          record,
          prediction: await api.predict(overrides?.[record.id] ?? record.measurements, true, 32),
        })),
      );
      setComparisons(results);
      for (const result of results) {
        const changed = overrides?.[result.record.id];
        if (changed) addRerun(result.record.id, result.prediction);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setBusy(false);
    }
  };

  const saveEditAndRerun = async () => {
    if (!editId || !draftValues) return;
    const problem = validateFeatureValues(draftValues);
    if (problem) { setError(problem); return; }
    updateRecord(editId, { measurements: draftValues });
    const refreshed = loadRecords();
    setRecords(refreshed);
    await runComparison({ [editId]: draftValues });
    setEditId(null);
  };

  const chartData = Array.from(
    new Set(comparisons.flatMap((item) => item.prediction.candidates.map((candidate) => candidate.crop))),
  ).map((crop) => {
    const row: Record<string, string | number> = { crop };
    comparisons.forEach((item, index) => {
      row[`Profile ${index + 1}`] = item.prediction.probabilities[crop] ?? 0;
    });
    return row;
  });

  const spread = FEATURE_KEYS.map((feature) => {
    const values = comparisons.map((item) => item.record.measurements[feature]);
    const raw = values.length > 1 ? Math.max(...values) - Math.min(...values) : 0;
    const range = meta.data?.dataset.profile.feature_ranges[feature];
    const normalized = range && range[1] > range[0] ? raw / (range[1] - range[0]) : raw;
    return { feature, raw, normalized };
  }).sort((a, b) => b.normalized - a.normalized);
  const largestDifference = spread[0]?.feature;

  if (meta.loading) return <Loading label="Loading profile units and training ranges…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  if (!meta.data) return null;
  const metadata = meta.data;

  return (
    <div className="space-y-6">
      <Note>
        Compare up to three profiles saved in <strong>this browser</strong>. Every comparison is
        recomputed with the real backend; stored predictions are never presented as new results.
      </Note>

      <Card title="Choose profiles" subtitle="Select two or three saved fields">
        {records.length === 0 ? (
          <p className="text-sm text-forest-800/70">No saved fields yet. Save a prediction from the Crop Prediction page first.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((record) => (
              <label key={record.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${selected.includes(record.id) ? 'border-forest-600 bg-forest-100/50' : 'border-forest-900/10 bg-white'}`}>
                <input
                  type="checkbox"
                  className="mt-1 accent-forest-700"
                  checked={selected.includes(record.id)}
                  onChange={() => toggle(record.id)}
                  disabled={!selected.includes(record.id) && selected.length >= 3}
                />
                <span>
                  <span className="block font-semibold">{record.fieldName}</span>
                  <span className="block text-xs text-forest-800/60">{record.date} · {record.modelVersion}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => void runComparison()} disabled={busy || selected.length < 2}>
            <Play className="h-4 w-4" aria-hidden="true" /> {busy ? 'Running predictions…' : 'Compare selected profiles'}
          </button>
          {comparisons.length > 0 && (
            <button type="button" className="btn-ghost" onClick={() => { setEditId(comparisons[0].record.id); setDraftValues({ ...comparisons[0].record.measurements }); }}>
              <Save className="h-4 w-4" aria-hidden="true" /> Edit first profile
            </button>
          )}
        </div>
        {error && <div className="mt-4"><ErrorState message={error} /></div>}
      </Card>

      {editId && draftValues && (
        <Card title="Edit and rerun profile" subtitle="The original prediction stays untouched; the rerun is added to its history">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURE_KEYS.map((feature: FeatureKey) => (
              <label key={feature} className="text-xs">
                {metadata.feature_meta[feature].label} ({metadata.feature_meta[feature].unit})
                <input
                  className="input mt-1"
                  type="number"
                  step="any"
                  value={draftValues[feature]}
                  onChange={(event) => setDraftValues({ ...draftValues, [feature]: Number(event.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn-primary" onClick={() => void saveEditAndRerun()} disabled={busy}><Save className="h-4 w-4" aria-hidden="true" /> Save and rerun</button>
            <button type="button" className="btn-ghost" onClick={() => { setEditId(null); setDraftValues(null); }}>Cancel</button>
          </div>
        </Card>
      )}

      {comparisons.length > 0 && (
        <div aria-live="polite" className="space-y-6">
          <Card title="Measurements side by side" subtitle={largestDifference ? `Largest normalized difference: ${largestDifference}` : undefined}>
            <div className="overflow-x-auto">
              <table className="table-base min-w-[720px]">
                <thead>
                  <tr>
                    <th>Measurement</th>
                    {comparisons.map((item) => <th key={item.record.id}>{item.record.fieldName}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {FEATURE_KEYS.map((feature) => (
                    <tr key={feature} className={feature === largestDifference ? 'bg-amber-100/40' : ''}>
                      <td className="font-semibold">{feature}</td>
                      {comparisons.map((item) => (
                        <td key={item.record.id} className="font-mono">
                          {formatNumber(item.record.measurements[feature], 3)}
                          {feature === largestDifference && <span className="ml-2 text-[10px] text-amber-800">largest spread</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {comparisons.map((item) => (
              <button
                key={item.record.id}
                type="button"
                className="btn-ghost mt-3"
                onClick={() => { setEditId(item.record.id); setDraftValues({ ...item.record.measurements }); }}
              >
                Edit {item.record.fieldName}
              </button>
            ))}
          </Card>

          <Card title="Aligned probability chart" subtitle="Model probabilities for the ranked crops in each profile">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
                  <XAxis dataKey="crop" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 1]} tickFormatter={(value) => `${Math.round(value * 100)}%`} />
                  <Tooltip formatter={(value: number) => formatPercent(value)} />
                  <Legend />
                  {comparisons.map((item, index) => (
                    <Bar key={item.record.id} dataKey={`Profile ${index + 1}`} fill={['#2f6b4f', '#d79b32', '#3f8363'][index]} radius={[4, 4, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Decision comparison" subtitle="Top-three crops, support status and all caution or abstention reasons">
            <div className="overflow-x-auto">
              <table className="table-base min-w-[760px]">
                <thead>
                  <tr>
                    <th>Profile</th>
                    <th>Status</th>
                    <th>Top three model outputs</th>
                    <th>Support</th>
                    <th>Caution / abstention reasons</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisons.map((item) => (
                    <tr key={item.record.id}>
                      <td className="font-semibold">{item.record.fieldName}</td>
                      <td><StatusPill status={item.prediction.decision_status} /></td>
                      <td>
                        {item.prediction.candidates.map((candidate) => (
                          <div key={candidate.crop} className="text-xs capitalize">
                            {candidate.rank}. {candidate.crop} · {formatPercent(candidate.probability)}
                          </div>
                        ))}
                      </td>
                      <td>{item.prediction.data_support.supported ? 'supported' : 'not supported'}</td>
                      <td className="text-xs text-amber-800">
                        {item.prediction.warnings.length ? item.prediction.warnings.join(' | ') : 'No warnings'}
                        {item.prediction.reason_codes.length ? ` (${item.prediction.reason_codes.join(', ')})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {comparisons.length === 0 && !busy && (
        <Card title="No comparison yet">
          <p className="text-sm text-forest-800/70"><GitCompareArrows className="mr-1 inline h-4 w-4" aria-hidden="true" />Select profiles above and run the comparison.</p>
        </Card>
      )}
    </div>
  );
}
