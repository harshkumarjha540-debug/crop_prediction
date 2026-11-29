import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, Stat, formatNumber } from '../components/ui';
import { useAsync } from '../hooks';

export function FeatureImportancePage() {
  const importance = useAsync(api.importance);

  if (importance.loading) return <Loading label="Loading permutation-importance results…" />;
  if (importance.error) return <ErrorState message={importance.error.detail} modelMissing={importance.error.status === 503} onRetry={() => void importance.reload()} />;
  if (!importance.data) return null;

  const ranked = [...importance.data.ranked_features].sort((a, b) => a.importance_mean - b.importance_mean);
  const top = importance.data.ranked_features[0];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Primary method" value="Permutation" hint="Repeated on validation data" accent />
        <Stat label="Scoring metric" value="Macro F1" hint={`${importance.data.repeats} repeats per feature`} />
        <Stat label="Most influential" value={top?.label ?? '—'} hint={top ? `Mean ΔF1 ${formatNumber(top.importance_mean, 4)}` : undefined} />
      </div>

      <Card title="Ranked original inputs" subtitle="Drop in validation macro F1 when one original column is shuffled">
        <ResponsiveContainer width="100%" height={420}>
          <BarChart data={ranked} layout="vertical" margin={{ left: 12, right: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
            <XAxis type="number" tick={{ fontSize: 10 }} />
            <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11 }} />
            <Tooltip
              formatter={(value: number) => formatNumber(value, 4)}
              labelFormatter={(_, payload) => String(payload?.[0]?.payload?.feature ?? '')}
            />
            <Bar dataKey="importance_mean" fill="#2f6b4f" radius={[0, 4, 4, 0]}>
              <ErrorBar dataKey="importance_std" width={4} strokeWidth={1} stroke="#0f2e22" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Numerical ranking" subtitle="Error bars show variability across repeated permutations.">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Rank</th><th>Feature</th><th>Mean Δ macro F1</th><th>Std</th></tr></thead>
              <tbody>
                {importance.data.ranked_features.map((row, index) => (
                  <tr key={row.feature}>
                    <td>{index + 1}</td>
                    <td className="font-semibold">{row.label} <span className="text-xs text-forest-800/60">({row.feature})</span></td>
                    <td className="font-mono">{formatNumber(row.importance_mean, 4)}</td>
                    <td className="font-mono">±{formatNumber(row.importance_std, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="How to read these scores">
          <p className="text-sm leading-relaxed text-forest-900">{importance.data.interpretation}</p>
          <div className="mt-4 space-y-3">
            <Note>Importance is computed through the complete prediction pipeline, so scores refer to the seven original input columns even if engineered ratios were used.</Note>
            <Note kind="warn">This describes model behaviour. It does not prove that changing a feature causes a crop to become suitable.</Note>
          </div>
        </Card>
      </div>
    </div>
  );
}
