import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Database, Info } from 'lucide-react';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from './ui';
import type { EvidenceResponse, FeatureKey, FeatureValues } from '../types';
import { FEATURE_KEYS, formatMeasurement } from '../lib/validation';

export function EvidencePanel({ features }: { features: FeatureValues }) {
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; detail: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .evidence({ ...features }, 5)
      .then((payload) => {
        if (active) setEvidence(payload);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const detail =
          err && typeof err === 'object' && 'detail' in err
            ? String((err as { detail: unknown }).detail)
            : 'Could not load supporting examples.';
        const status =
          err && typeof err === 'object' && 'status' in err
            ? Number((err as { status: unknown }).status)
            : 0;
        setError({ status, detail });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [features.N, features.P, features.K, features.temperature, features.humidity, features.ph, features.rainfall]);

  if (loading) return <Loading label="Finding the five nearest real training rows…" />;
  if (error) return <ErrorState message={error.detail} modelMissing={error.status === 503} />;
  if (!evidence) return null;

  const differences = FEATURE_KEYS.map((feature: FeatureKey) => ({
    feature,
    mean_scaled_difference:
      evidence.examples.reduce(
        (sum, example) => sum + example.differences[feature].scaled_absolute_delta,
        0,
      ) / evidence.examples.length,
  })).sort((a, b) => b.mean_scaled_difference - a.mean_scaled_difference);

  return (
    <div className="space-y-5">
      <Note>
        <Database className="mr-1 inline h-4 w-4" aria-hidden="true" />
        Source: {String(evidence.dataset_source.name)} by {String(evidence.dataset_source.author)}, row indices from the{' '}
        {String(evidence.dataset_source.partition)}. Dataset SHA-256 {String(evidence.dataset_source.dataset_sha256).slice(0, 12)}…
      </Note>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl bg-forest-100/60 p-4">
          <p className="text-xs uppercase tracking-wide text-forest-800/60">Model top crop</p>
          <p className="mt-1 font-display text-xl font-semibold capitalize text-forest-950">{evidence.base_top_crop}</p>
        </div>
        <div className="rounded-xl bg-forest-100/60 p-4">
          <p className="text-xs uppercase tracking-wide text-forest-800/60">Top model probability</p>
          <p className="mt-1 font-display text-xl font-semibold text-forest-950">{formatPercent(evidence.base_top_probability)}</p>
        </div>
        <div className="rounded-xl bg-forest-100/60 p-4">
          <p className="text-xs uppercase tracking-wide text-forest-800/60">Nearest-label agreement</p>
          <p className="mt-1 font-display text-xl font-semibold text-forest-950">{formatPercent(evidence.neighbor_agreement, 0)}</p>
        </div>
      </div>

      <Card title="What the nearby labels say" subtitle="Five nearest training rows in the training-only scaled feature space">
        <p className="text-sm text-forest-900">{evidence.explanation}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusPill status={evidence.mixed_labels ? 'caution' : 'recommendation_available'} />
          {evidence.label_counts.map((entry) => (
            <span key={entry.crop} className="chip bg-forest-100 text-forest-800">
              {entry.crop}: {entry.count}
            </span>
          ))}
        </div>
        <div className="mt-4"><Note kind="warn"><AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden="true" />{evidence.distinction}</Note></div>
      </Card>

      <Card title="How far your inputs are from each example" subtitle="Mean absolute difference per measurement, scaled by training spread">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={differences} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
              <XAxis type="number" tickFormatter={(value) => `${value.toFixed(1)}σ`} />
              <YAxis type="category" dataKey="feature" width={88} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(value: number) => `${formatNumber(value)} training-scale units`} />
              <Bar dataKey="mean_scaled_difference" fill="#d79b32" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="Five nearest training examples" subtitle="Measurements are shown on the documented dataset scale">
        <div className="overflow-x-auto">
          <table className="table-base min-w-[900px]">
            <thead>
              <tr>
                <th>#</th>
                <th>Training row</th>
                <th>Crop label</th>
                {FEATURE_KEYS.map((feature) => <th key={feature}>{feature}</th>)}
                <th>Scaled distance</th>
              </tr>
            </thead>
            <tbody>
              {evidence.examples.map((example) => (
                <tr key={example.training_row_index}>
                  <td>{example.rank}</td>
                  <td className="font-mono text-xs">row_{example.training_row_index}</td>
                  <td className="font-semibold capitalize">
                    {example.crop}
                    {example.matches_model_top_crop && <span className="ml-1 text-[10px] text-forest-600">matches top</span>}
                  </td>
                  {FEATURE_KEYS.map((feature) => (
                    <td key={feature}>
                      {formatMeasurement(example.values[feature])}
                      <span className={`ml-1 text-[10px] ${example.differences[feature].delta >= 0 ? 'text-amber-700' : 'text-blue-700'}`}>
                        {example.differences[feature].delta >= 0 ? '+' : ''}
                        {formatMeasurement(example.differences[feature].delta)}
                      </span>
                    </td>
                  ))}
                  <td>{formatNumber(example.scaled_distance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-forest-800/60">
          <Info className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
          Signed offsets show how each neighbour differs from your input. Support distance gate:{' '}
          {formatNumber(evidence.support.threshold)}; this row is {evidence.support.supported ? 'supported' : 'not supported'}.
        </p>
      </Card>
    </div>
  );
}
