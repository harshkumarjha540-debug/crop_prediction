import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, Stat, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';

export function ModelComparisonPage() {
  const meta = useAsync(api.metadata);
  const metrics = useAsync(api.metrics);

  if (meta.loading || metrics.loading) return <Loading label="Loading measured comparison and evaluation results…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => { void meta.reload(); void metrics.reload(); }} />;
  if (!meta.data || !metrics.data) return null;

  const rows = [...meta.data.model_comparison.results].sort((a, b) => b.cv_f1_macro_mean - a.cv_f1_macro_mean);
  const { validation, test, abstention_test } = metrics.data;
  const maxValue = Math.max(...test.confusion_matrix.matrix.flat(), 1);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Selected model" value={meta.data.model_comparison.chosen.model.replace(/_/g, ' ')} hint={`CV macro F1 ${formatNumber(meta.data.model_comparison.chosen.cv_f1_macro_mean)}`} accent />
        <Stat label="CV folds" value={meta.data.split.folds} hint="Same stratified folds for every classifier" />
        <Stat label="Validation macro F1" value={formatNumber(validation.macro_f1)} hint={`Top-3 ${formatPercent(validation.top_3_accuracy)}`} />
        <Stat label="Test macro F1" value={formatNumber(test.macro_f1)} hint={`Log loss ${formatNumber(test.multiclass_log_loss)}`} />
      </div>

      <Card title="Cross-validation comparison" subtitle="Training partition only · scoring = macro F1 · identical folds for all models">
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Model</th><th>Features</th><th>CV macro F1</th><th>Std</th><th>Accuracy</th><th>Fit time (s)</th><th>Settings</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const chosen = row.model === meta.data!.model_comparison.chosen.model && row.feature_set === (
                  meta.data!.model_comparison.keep_engineered_features ? 'engineered' : 'original'
                );
                return (
                  <tr key={`${row.model}-${row.feature_set}`} className={chosen ? 'bg-amber-100/50' : ''}>
                    <td className="font-semibold text-forest-900">{row.model.replace(/_/g, ' ')}{chosen && <span className="ml-2 text-amber-700">★</span>}</td>
                    <td>{row.feature_set}</td>
                    <td className="font-mono">{formatNumber(row.cv_f1_macro_mean, 4)}</td>
                    <td className="font-mono">±{formatNumber(row.cv_f1_macro_std, 4)}</td>
                    <td className="font-mono">{formatNumber(row.cv_accuracy_mean, 4)}</td>
                    <td className="font-mono">{formatNumber(row.training_time_seconds, 3)}</td>
                    <td className="max-w-xs truncate text-xs text-forest-800/70" title={row.settings}>{row.settings}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4"><Note>Engineered ratios were kept only if mean CV macro F1 improved by more than 0.001. Gain observed: {formatNumber(meta.data.model_comparison.engineered_feature_gain, 4)}.</Note></div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Hyperparameter tuning" subtitle="Grid search on training CV; validation used only to assess calibration.">
          <div className="space-y-3">
            {meta.data.model_selection.searches.map((search) => (
              <div key={String(search.model)} className="rounded-xl border border-forest-900/10 p-3 text-sm">
                <p className="font-semibold text-forest-900">{String(search.model).replace(/_/g, ' ')} · {String(search.combinations)} combinations</p>
                <p className="mt-1 text-forest-800/70">
                  Before {formatNumber(Number(search.before_tuning_cv_f1), 4)} → after{' '}
                  {formatNumber(Number(search.after_tuning_cv_f1), 4)} (gain {formatNumber(Number(search.gain), 4)})
                </p>
                <p className="mt-1 text-xs text-forest-800/60">CV std at best: ±{formatNumber(Number(search.cv_f1_std_at_best), 4)}</p>
                <p className="mt-1 truncate font-mono text-xs text-forest-800/70" title={JSON.stringify(search.best_params)}>
                  {JSON.stringify(search.best_params)}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <Note>
              Selected calibration: {String(meta.data.model_selection.calibration.chosen)}. Validation Brier{' '}
              {formatNumber(Number(meta.data.model_selection.calibration.raw_validation_brier), 4)} →{' '}
              {formatNumber(Number(meta.data.model_selection.calibration.calibrated_validation_brier), 4)}.
            </Note>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold text-forest-900">Validation reliability (top-class confidence)</p>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart
                data={(meta.data.model_selection.calibration.reliability_validation as Array<Record<string, number | null>>)
                  .filter((point) => Number(point.count) > 0 && point.mean_confidence !== null)
                  .map((point) => ({ confidence: Number(point.mean_confidence), accuracy: Number(point.observed_accuracy) }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
                <XAxis type="number" domain={[0, 1]} dataKey="confidence" tickFormatter={(value: number) => `${Math.round(value * 100)}%`} tick={{ fontSize: 10 }} />
                <YAxis type="number" domain={[0, 1]} tickFormatter={(value: number) => `${Math.round(value * 100)}%`} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(value: number) => formatPercent(value)} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#d79b32" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="accuracy" stroke="#2f6b4f" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
            <p className="mt-1 text-[11px] text-forest-800/60">Dotted amber line = perfect calibration; green line = observed accuracy in each confidence bin.</p>
          </div>
        </Card>

        <Card title="Held-out test metrics" subtitle="Evaluated once after model, calibration and decision gates were frozen.">
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['Accuracy', formatPercent(test.accuracy)],
              ['Macro precision', formatNumber(test.macro_precision, 4)],
              ['Macro recall', formatNumber(test.macro_recall, 4)],
              ['Macro F1', formatNumber(test.macro_f1, 4)],
              ['Top-3 accuracy', formatPercent(test.top_3_accuracy)],
              ['Multiclass log loss', formatNumber(test.multiclass_log_loss, 4)],
              ['Multiclass Brier', formatNumber(test.multiclass_brier, 4)],
              ['Abstention coverage', formatPercent(abstention_test.coverage)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-forest-100/60 p-3">
                <p className="text-xs uppercase text-forest-800/60">{label}</p>
                <p className="mt-1 font-display text-lg font-semibold text-forest-950">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4"><Note kind="warn">Random-split performance does not establish performance on unseen farms, locations or future seasons.</Note></div>
        </Card>
      </div>

      <Card title="Confusion matrix — held-out test" subtitle="Rows are true crops, columns are predicted crops.">
        <div className="max-h-[520px] overflow-auto">
          <table className="table-base text-[10px]">
            <thead>
              <tr>
                <th className="sticky left-0 bg-parchment">True ↓ / Pred →</th>
                {test.confusion_matrix.labels.map((label) => (
                  <th key={label} className="whitespace-nowrap">{label.slice(0, 5)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {test.confusion_matrix.matrix.map((row, i) => (
                <tr key={test.confusion_matrix.labels[i]}>
                  <th className="sticky left-0 whitespace-nowrap bg-parchment">{test.confusion_matrix.labels[i]}</th>
                  {row.map((value, j) => (
                    <td
                      key={j}
                      className="p-1 text-center"
                      style={{ backgroundColor: value ? `rgba(47,107,79,${0.15 + 0.7 * (value / maxValue)})` : 'transparent' }}
                      title={`${test.confusion_matrix.labels[i]} → ${test.confusion_matrix.labels[j]}: ${value}`}
                    >
                      {value || ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
