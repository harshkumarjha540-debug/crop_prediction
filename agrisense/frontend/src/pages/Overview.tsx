import { Link } from 'react-router-dom';
import { ArrowRight, Database, Fingerprint, Gauge, ShieldAlert, Sprout } from 'lucide-react';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, Stat, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';

const REASON_TEXT: Record<string, string> = {
  LOW_DATA_SUPPORT: 'Few training examples resemble the input.',
  SPARSE_LOCAL_NEIGHBORS: 'Nearby labelled examples are sparse.',
  CONFLICTING_LOCAL_LABELS: 'Nearby examples disagree about the label.',
  LOW_MODEL_PROBABILITY: 'Model probability is spread across crops.',
  AMBIGUOUS_TOP_TWO: 'Top two crops receive similar probabilities.',
  UNSTABLE_UNDER_PERTURBATION: 'Small measurement changes switch the crop.',
  OUT_OF_TRAINING_RANGE: 'A measurement is outside the observed range.',
};

export function OverviewPage() {
  const meta = useAsync(api.metadata);
  const metrics = useAsync(api.metrics);

  if (meta.loading || metrics.loading) return <Loading label="Loading dataset and evaluation results…" />;
  if (meta.error) {
    return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => { void meta.reload(); void metrics.reload(); }} />;
  }
  if (!meta.data) return null;

  const { dataset, model_comparison } = meta.data;
  const bestModel = model_comparison.chosen.model.replace(/_/g, ' ');
  const test = metrics.data?.test;
  const abstention = metrics.data?.abstention_test;
  const distribution = dataset.profile.class_distribution;
  const reasons = Object.entries(abstention?.reason_code_counts ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl bg-forest-900 p-6 text-forest-100 md:p-10">
        <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">College ML project · reproducible pipeline</p>
            <h2 className="mt-3 max-w-2xl font-display text-3xl leading-tight text-white md:text-4xl">
              Crop suitability under changing soil and weather conditions
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-forest-100/80">
              AgriSense classifies seven soil and weather measurements using a model trained on
              historical crop labels. It reports ranked alternatives, model probability, training-data
              support and perturbation stability — and abstains when the evidence is weak.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/predict" className="btn-primary bg-amber-500 text-forest-950 hover:bg-amber-400">
                <Sprout className="h-4 w-4" aria-hidden="true" /> Open prediction tool <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/methodology" className="btn-ghost border-forest-100/20 bg-transparent text-forest-100 hover:bg-forest-800">
                Read methodology
              </Link>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Database, label: 'Observations', value: dataset.profile.dimensions.rows.toLocaleString() },
              { icon: Sprout, label: 'Crop classes', value: String(distribution.length) },
              { icon: Gauge, label: 'Selected model', value: bestModel },
              { icon: Fingerprint, label: 'Dataset SHA-256', value: `${dataset.fingerprint.sha256.slice(0, 10)}…` },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2xl border border-forest-100/10 bg-forest-950/50 p-4">
                <Icon className="h-5 w-5 text-amber-400" aria-hidden="true" />
                <p className="mt-3 text-xs uppercase tracking-wide text-forest-100/60">{label}</p>
                <p className="mt-1 break-words font-display text-lg font-semibold text-white">{value}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="CV macro F1 (train)" value={formatNumber(model_comparison.chosen.cv_f1_macro_mean)} hint="5-fold stratified cross-validation" accent />
        <Stat label="Held-out test macro F1" value={formatNumber(test?.macro_f1)} hint={`${test?.samples ?? '—'} frozen test rows`} />
        <Stat label="Test accuracy" value={formatPercent(test?.accuracy)} hint={`Top-3: ${formatPercent(test?.top_3_accuracy)}`} />
        <Stat label="Test coverage" value={formatPercent(abstention?.coverage)} hint={`${abstention?.abstained ?? '—'} abstentions`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Crop distribution" subtitle="Measured directly from the supplied CSV">
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {distribution.map((item) => (
              <div key={item.crop} className="grid grid-cols-[110px_1fr_36px] items-center gap-2 text-xs">
                <span className="capitalize text-forest-900">{item.crop}</span>
                <div className="h-2 rounded-full bg-forest-100">
                  <div className="h-2 rounded-full bg-forest-600" style={{ width: `${(item.count / distribution[0].count) * 100}%` }} />
                </div>
                <span className="text-right text-forest-800/70">{item.count}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="When recommendations require caution" subtitle="Why the system may withhold a crop">
          <div className="space-y-3">
            {reasons.length === 0 && <p className="text-sm text-forest-800/70">No held-out cases triggered these gates.</p>}
            {reasons.map(([code, count]) => (
              <div key={code} className="flex items-start gap-3 rounded-xl bg-forest-100/50 p-3">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-forest-900">{REASON_TEXT[code] ?? code}</p>
                  <p className="text-xs text-forest-800/60">{code} · {count} held-out cases</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <Note kind="warn">
              Model probability is not a measured probability of crop survival, yield, profitability
              or real-world suitability. Stable predictions can still be wrong.
            </Note>
          </div>
        </Card>
      </div>

      <Card title="Dataset provenance" subtitle="Source and reproducibility evidence">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="text-sm">
            <p className="font-semibold text-forest-900">{meta.data.dataset.source.name}</p>
            <p className="mt-1 text-forest-800/70">{meta.data.dataset.source.context}</p>
            <a className="mt-2 inline-block text-forest-700 underline" href={meta.data.dataset.source.url} target="_blank" rel="noreferrer">
              Dataset source
            </a>
            <p className="mt-2 text-xs text-forest-800/60">License: {meta.data.dataset.source.license}</p>
          </div>
          <div className="rounded-xl bg-forest-950/5 p-3 font-mono text-xs break-all text-forest-900">
            SHA-256: {dataset.fingerprint.sha256}<br />
            Trained: {meta.data.trained_at_utc}<br />
            Version: {meta.data.model_version}
          </div>
        </div>
      </Card>
    </div>
  );
}
