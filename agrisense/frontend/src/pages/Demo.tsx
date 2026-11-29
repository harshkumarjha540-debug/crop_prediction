import { useState } from 'react';
import { ArrowLeft, ArrowRight, Info, Play } from 'lucide-react';
import { api } from '../api';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import { FEATURE_KEYS } from '../lib/validation';
import type { DemoExample, PredictionResponse } from '../types';

type Results = Record<string, PredictionResponse>;

function PredictionCard({ example, prediction }: { example: DemoExample; prediction: PredictionResponse }) {
  return (
    <div className="rounded-2xl border border-forest-900/10 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold capitalize text-forest-950">{example.title}</h3>
        <StatusPill status={prediction.decision_status} />
      </div>
      <p className="mt-1 text-xs text-forest-800/60">Training row_{example.training_row_index}</p>
      <p className="mt-3 text-sm">
        Decision crop: <strong className="capitalize">{prediction.recommended_crop ?? 'none (abstained)'}</strong>
      </p>
      <div className="mt-3 space-y-1">
        {prediction.candidates.slice(0, 3).map((candidate) => (
          <div key={candidate.crop} className="flex justify-between text-sm">
            <span className="capitalize">{candidate.rank}. {candidate.crop}</span>
            <span className="font-mono">{formatPercent(candidate.probability)}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-forest-800/60">
        Support: {prediction.data_support.supported ? 'supported' : 'not supported'} · scaled distance {formatNumber(prediction.data_support.distance)} / gate {formatNumber(prediction.data_support.threshold)}
      </p>
      {prediction.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-800">
          {prediction.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      )}
    </div>
  );
}

export function DemoPage() {
  const demo = useAsync(api.demoExamples);
  const [step, setStep] = useState(0);
  const [results, setResults] = useState<Results>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (demo.loading) return <Loading label="Loading real dataset examples for the walkthrough…" />;
  if (demo.error) return <ErrorState message={demo.error.detail} modelMissing={demo.error.status === 503} onRetry={() => void demo.reload()} />;
  if (!demo.data) return null;

  const examples = demo.data.examples;
  const current = examples[step];
  const comparisonKeys = ['comparison_a', 'comparison_b'];

  const run = async () => {
    const keys = current.key === 'comparison_b' ? comparisonKeys : [current.key];
    setBusy(true);
    setError(null);
    try {
      const entries = await Promise.all(
        keys.map(async (key) => {
          const example = examples.find((item) => item.key === key);
          if (!example) throw new Error('Demo example is unavailable.');
          return [key, await api.predict(example.features, true, 32)] as const;
        }),
      );
      setResults((previous) => ({ ...previous, ...Object.fromEntries(entries) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live prediction failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Note>
        College walkthrough: every prediction below is computed by the real FastAPI backend from
        real dataset rows. No result is pre-written.
      </Note>

      <Card
        title={`Step ${step + 1} of ${examples.length}: ${current.title}`}
        subtitle={current.prompt}
        action={
          <span className="inline-flex items-center gap-1 text-xs text-forest-800/70" title={current.tooltip} aria-label={current.tooltip}>
            <Info className="h-4 w-4" aria-hidden="true" /> tooltip
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="table-base min-w-[640px]">
            <thead><tr><th>Measurement</th><th>Value</th></tr></thead>
            <tbody>
              {FEATURE_KEYS.map((feature) => (
                <tr key={feature}><td>{feature}</td><td className="font-mono">{formatNumber(current.features[feature], 3)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-forest-800/60">
          Source: {demo.data.dataset_source.name}, {demo.data.dataset_source.author} · row_{current.training_row_index} · {current.source_partition} · SHA-256 {demo.data.dataset_source.dataset_sha256.slice(0, 12)}…
        </p>
        <p className="mt-2 text-xs text-forest-800/60">{current.tooltip}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => void run()} disabled={busy}>
            <Play className="h-4 w-4" aria-hidden="true" /> {busy ? 'Computing real prediction…' : 'Run this step'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Previous
          </button>
          <button type="button" className="btn-ghost" onClick={() => setStep((value) => Math.min(examples.length - 1, value + 1))} disabled={step === examples.length - 1}>
            Next <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {error && <div className="mt-4"><ErrorState message={error} /></div>}
      </Card>

      {current.key === 'comparison_b' ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {comparisonKeys.map((key) => {
            const example = examples.find((item) => item.key === key);
            return example && results[key] ? <PredictionCard key={key} example={example} prediction={results[key]} /> : null;
          })}
        </div>
      ) : (
        results[current.key] && <PredictionCard example={current} prediction={results[current.key]} />
      )}

      {results.unsupported && (
        <Note kind="warn">
          The low-support row shows how the abstention policy works. Support is a dataset diagnostic,
          not a field verdict.
        </Note>
      )}

      <Card title="Dataset provenance" subtitle="Shown on every step so the demonstration source is unambiguous">
        <p className="text-sm text-forest-900">{demo.data.note}</p>
        <p className="mt-2 text-xs text-forest-800/60">Source URL: {demo.data.dataset_source.url}</p>
      </Card>
    </div>
  );
}
