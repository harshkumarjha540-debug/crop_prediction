import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FlaskConical, Play } from 'lucide-react';
import { api } from '../api';
import { FeatureForm } from '../components/FeatureForm';
import { Card, ErrorState, Loading, Note, Stat, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import type { FeatureKey, FeatureValues, RobustnessResponse, ScenarioResponse } from '../types';

const KEYS: FeatureKey[] = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'];

interface SingleResult {
  feature: FeatureKey;
  response: RobustnessResponse;
}

export function RobustnessPage() {
  const meta = useAsync(api.metadata);
  const [values, setValues] = useState<FeatureValues | null>(null);
  const [simulations, setSimulations] = useState(500);
  const [seed, setSeed] = useState(42);
  const [method, setMethod] = useState<'independent' | 'neighborhood'>('independent');
  const [single, setSingle] = useState<SingleResult[]>([]);
  const [joint, setJoint] = useState<RobustnessResponse | null>(null);
  const [neighborhood, setNeighborhood] = useState<RobustnessResponse | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (meta.data?.example_input) setValues({ ...meta.data.example_input });
  }, [meta.data]);

  if (meta.loading) return <Loading label="Loading perturbation presets and a real base input…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  if (!meta.data || !values) return null;

  const presets = (meta.data.robustness_config.presets ?? {}) as Record<string, Array<{ delta: number; mode: 'relative' | 'absolute' }>>;
  const maxSimulations = Number(meta.data.robustness_config.max_simulations ?? 2000);

  const run = async () => {
    setBusy(true);
    setError(null);
    setSingle([]);
    setJoint(null);
    setNeighborhood(null);
    setScenarios(null);
    try {
      const perFeature = await Promise.all(
        KEYS.map(async (feature) => {
          const settings = (presets[feature] ?? []).map((setting) => ({ feature, ...setting }));
          const response = await api.robustness(values, settings, simulations, seed, 'independent');
          return { feature, response };
        }),
      );
      const allSettings = KEYS.flatMap((feature) =>
        (presets[feature] ?? []).map((setting) => ({ feature, ...setting })),
      );
      const [jointResult, neighborhoodResult, scenarioResult] = await Promise.all([
        api.robustness(values, allSettings, simulations, seed, method),
        api.robustness(values, [], simulations, seed, 'neighborhood'),
        api.scenarios(values),
      ]);
      setSingle(perFeature);
      setJoint(jointResult);
      setNeighborhood(neighborhoodResult);
      setScenarios(scenarioResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Robustness simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const retentionRows = [
    ...(joint ? [{ name: 'Joint independent', retention: joint.result.label_retention_fraction }] : []),
    ...(neighborhood ? [{ name: 'Joint neighborhood', retention: neighborhood.result.label_retention_fraction }] : []),
    ...single.map((item) => ({
      name: `± ${item.feature}`,
      retention: item.response.result.label_retention_fraction,
    })),
  ].filter((row) => row.retention !== null);

  const switchRows = (joint?.result.most_frequent_alternative_crops ?? []).map(([crop, count]) => ({
    crop,
    count,
  }));

  return (
    <div className="space-y-6">
      <Note kind="warn">
        Hypothetical sensitivity experiments only. Perturbed samples have no new ground-truth
        labels, so label retention is <strong>not accuracy</strong> and is not a climate forecast.
      </Note>

      <Card title="Base input and simulation settings" subtitle="Start from a real dataset row, then apply bounded measurement changes.">
        <FeatureForm
          values={values}
          onChange={setValues}
          metadata={meta.data}
          onReset={() => setValues({ ...meta.data!.example_input ?? values })}
          onExample={() => setValues({ ...meta.data!.example_input ?? values })}
          disabled={busy}
        />
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="mr-2 font-semibold text-forest-800">Simulations</span>
            <input className="input w-28" type="number" min={1} max={maxSimulations} value={simulations} onChange={(event) => setSimulations(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mr-2 font-semibold text-forest-800">Seed</span>
            <input className="input w-24" type="number" min={0} value={seed} onChange={(event) => setSeed(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mr-2 font-semibold text-forest-800">Joint method</span>
            <select className="input w-auto" value={method} onChange={(event) => setMethod(event.target.value as 'independent' | 'neighborhood')}>
              <option value="independent">Independent bounded</option>
              <option value="neighborhood">Neighborhood-based</option>
            </select>
          </label>
          <button type="button" className="btn-primary" onClick={() => void run()} disabled={busy || simulations < 1 || simulations > maxSimulations}>
            <Play className="h-4 w-4" aria-hidden="true" /> {busy ? 'Running…' : 'Run experiments'}
          </button>
        </div>
        {error && <p className="mt-3 text-sm font-medium text-red-700" role="alert">{error}</p>}
      </Card>

      {!joint && !single.length && !busy && (
        <Card title="No simulation results yet">
          <p className="text-sm text-forest-800/70">
            Run the bounded experiments to measure label retention, crop-switch frequency and
            unsupported-sample fractions. Results come from the trained model, not placeholders.
          </p>
        </Card>
      )}

      {single.length > 0 && joint && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Base crop" value={joint.result.base_predicted_crop} hint={`Base probability ${formatPercent(joint.result.base_probability)}`} accent />
            <Stat label="Joint retention" value={formatPercent(joint.result.label_retention_fraction)} hint={`${joint.result.n_samples} bounded samples`} />
            <Stat label="Unsupported samples" value={formatPercent(joint.result.unsupported_fraction)} hint="Outside model support diagnostic" />
            <Stat label="Neighborhood retention" value={formatPercent(neighborhood?.result.label_retention_fraction)} hint="Relationship-preserving method" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Label retention by experiment" subtitle="Higher retention means the base label was kept more often.">
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={retentionRows} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
                  <XAxis type="number" domain={[0, 1]} tickFormatter={(value) => `${Math.round(value * 100)}%`} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(value: number) => formatPercent(value)} />
                  <Bar dataKey="retention" fill="#2f6b4f" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card title="Most frequent alternative crops" subtitle="Among joint-perturbation samples that switched label.">
              {switchRows.length === 0 ? (
                <p className="text-sm text-forest-800/70">No crop switches were observed in this run.</p>
              ) : (
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={switchRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#173f3022" />
                    <XAxis dataKey="crop" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" height={60} />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="count" fill="#d79b32" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>
          </div>

          <Card title="One-feature-at-a-time sensitivity" subtitle="Each feature varied within the editable demonstration presets.">
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Feature</th><th>Retention</th><th>Switch rate</th><th>Unsupported</th><th>Support note</th></tr></thead>
                <tbody>
                  {single.map(({ feature, response }) => (
                    <tr key={feature}>
                      <td className="font-semibold">{feature}</td>
                      <td>{formatPercent(response.result.label_retention_fraction)}</td>
                      <td>{formatPercent(response.result.crop_switch_fraction)}</td>
                      <td>{formatPercent(response.result.unsupported_fraction)}</td>
                      <td className="text-xs text-forest-800/70">
                        {response.result.supported_perturbations.insufficient_support
                          ? response.result.supported_perturbations.message
                          : `${response.result.supported_perturbations.count} supported samples`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Hypothetical scenarios" subtitle="Exact changes applied to the same base input.">
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Scenario</th><th>Applied changes</th><th>Predicted crop</th><th>Probability</th><th>Support</th></tr></thead>
                <tbody>
                  {(scenarios?.scenarios ?? []).map((scenario) => (
                    <tr key={scenario.scenario_key}>
                      <td className="font-semibold">{scenario.title}</td>
                      <td className="font-mono text-xs">{scenario.exact_changes.map((change) => change.display).join(' · ')}</td>
                      <td className="capitalize">{scenario.predicted_crop}</td>
                      <td>{formatPercent(scenario.probability)}</td>
                      <td>{scenario.supported ? 'Supported' : `Unsupported${scenario.out_of_range_features.length ? `: ${scenario.out_of_range_features.join(', ')}` : ''}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {scenarios && <div className="mt-4"><Note kind="warn">{scenarios.disclaimer}</Note></div>}
          </Card>

          <Card title="Simulation method comparison" subtitle="Independent noise versus nearby observed feature combinations.">
            <div className="grid gap-4 md:grid-cols-2 text-sm">
              <div className="rounded-xl bg-forest-100/60 p-4">
                <p className="font-semibold text-forest-900">Independent bounded</p>
                <p className="mt-1 text-forest-800/70">{joint.settings_applied.length} delta settings applied independently; can create off-manifold combinations.</p>
                <p className="mt-2">Retention {formatPercent(joint.result.label_retention_fraction)} · supported retention{' '}
                  {formatPercent(joint.result.supported_perturbations.label_retention_fraction)}</p>
              </div>
              <div className="rounded-xl bg-forest-100/60 p-4">
                <p className="font-semibold text-forest-900">Neighborhood-based</p>
                <p className="mt-1 text-forest-800/70">Moves toward nearby real training rows, preserving relationships between measurements.</p>
                <p className="mt-2">Retention {formatPercent(neighborhood?.result.label_retention_fraction)} · supported retention{' '}
                  {formatPercent(neighborhood?.result.supported_perturbations.label_retention_fraction)}</p>
              </div>
            </div>
            <div className="mt-4"><Note><FlaskConical className="mr-1 inline h-4 w-4" aria-hidden="true" /> All simulation settings are illustrative, not established sensor errors.</Note></div>
          </Card>
        </>
      )}
    </div>
  );
}
