import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookmarkPlus, CircleCheck, CircleAlert, CircleSlash, Eye, EyeOff, FileText, Play, ShieldCheck, TrendingUp } from 'lucide-react';
import { api } from '../api';
import { EvidencePanel } from '../components/EvidencePanel';
import { FeatureForm } from '../components/FeatureForm';
import { GuidedExamplePicker } from '../components/GuidedExamplePicker';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import { createRecord, loadRecords } from '../lib/notebook';
import { validateFeatureValues } from '../lib/validation';
import type { DemoExample, FeatureValues, PredictionResponse } from '../types';



export function PredictionPage() {
  const meta = useAsync(api.metadata);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [values, setValues] = useState<FeatureValues | null>(null);
  const [submittedValues, setSubmittedValues] = useState<FeatureValues | null>(null);
  const [fieldName, setFieldName] = useState('');
  const [notes, setNotes] = useState('');
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [showEvidence, setShowEvidence] = useState(false);
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [predictionError, setPredictionError] = useState<{ status: number; detail: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const recordId = searchParams.get('load');
    const saved = recordId ? loadRecords().find((record) => record.id === recordId) : null;
    if (saved) {
      setValues({ ...saved.measurements });
      setFieldName(saved.fieldName);
      setNotes(saved.notes);
      return;
    }
    if (meta.data?.example_input) setValues({ ...meta.data.example_input });
  }, [meta.data, searchParams]);

  const submit = async () => {
    const problem = validateFeatureValues(values);
    setValidationError(problem);
    if (problem || !values) return;
    setSubmitting(true);
    setPredictionError(null);
    setResult(null);
    setSavedMessage(null);
    setShowEvidence(false);
    try {
      const prediction = await api.predict(values, true, 32);
      setResult(prediction);
      setSubmittedValues({ ...values });
    } catch (err) {
      const detail =
        err && typeof err === 'object' && 'detail' in err
          ? String((err as { detail: unknown }).detail)
          : 'Prediction request failed';
      const status =
        err && typeof err === 'object' && 'status' in err
          ? Number((err as { status: unknown }).status)
          : 0;
      setPredictionError({ status, detail });
    } finally {
      setSubmitting(false);
    }
  };

  const save = () => {
    if (!result || !submittedValues) return;
    const record = createRecord({
      fieldName,
      date: new Date().toISOString().slice(0, 10),
      notes,
      measurements: submittedValues,
      prediction: result,
    });
    setSavedMessage(`Saved “${record.fieldName}” in this browser. The original prediction is preserved.`);
  };

  const openReport = () => {
    if (!result || !submittedValues) return;
    sessionStorage.setItem(
      'agrisense.current-report',
      JSON.stringify({
        fieldName: fieldName || 'Unnamed prediction',
        date: new Date().toISOString(),
        notes,
        measurements: submittedValues,
        prediction: result,
      }),
    );
    navigate('/report');
  };

  const openProfitAdvisor = () => {
    if (!submittedValues) return;
    sessionStorage.setItem('agrisense.profit-inputs', JSON.stringify(submittedValues));
    navigate('/profit-advisor');
  };

  const applyExample = (example: DemoExample) => {
    setValues({ ...example.features });
    setValidationError(null);
    setPredictionError(null);
    setResult(null);
    setSubmittedValues(null);
    setSavedMessage(null);
    setShowEvidence(false);
  };

  if (meta.loading) return <Loading label="Loading feature schema and a real example input…" />;
  if (meta.error) {
    return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  }
  if (!meta.data || !values) return <Loading label="Preparing the input form…" />;

  const support = result?.data_support;
  const minStability = meta.data.abstention_thresholds.min_stability ?? 0.5;

  return (
    <div className="space-y-6">
      <Note>
        Start from a real dataset row below, then adjust any measurement. Values outside the
        dataset range are accepted so you can test support detection.
      </Note>

      <Card
        title="Seven soil and weather measurements"
        subtitle="Units follow the dataset source card; nutrient units are deliberately left on the dataset scale."
        action={
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={submitting}>
            <Play className="h-4 w-4" aria-hidden="true" /> {submitting ? 'Predicting…' : 'Predict crop'}
          </button>
        }
      >
        <div className="mb-5 border-b border-forest-900/10 pb-5">
          <GuidedExamplePicker onSelect={applyExample} disabled={submitting} />
        </div>
        <FeatureForm
          values={values}
          onChange={(next) => { setValues(next); setValidationError(null); }}
          metadata={meta.data}
          onReset={() => setValues({ ...meta.data!.example_input ?? values })}
          onExample={() => setValues({ ...meta.data!.example_input ?? values })}
          disabled={submitting}
        />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Field name (for saving)</span>
            <input className="input" value={fieldName} onChange={(event) => setFieldName(event.target.value)} placeholder="e.g. North plot A" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Notes</span>
            <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional observation about this field" />
          </label>
        </div>
        {savedMessage && <p className="mt-3 text-sm font-medium text-forest-700" role="status">{savedMessage}</p>}
        {validationError && (
          <p className="mt-3 text-sm font-medium text-red-700" role="alert">{validationError}</p>
        )}
        {predictionError && (
          <div className="mt-4">
            <ErrorState message={predictionError.detail} modelMissing={predictionError.status === 503} />
          </div>
        )}
      </Card>

      {!result && !submitting && (
        <Card title="No prediction yet">
          <p className="text-sm text-forest-800/70">
            Submit the form to see ranked crops, model probabilities, data support, stability and
            any reasons for caution or abstention. No mock predictions are shown.
          </p>
        </Card>
      )}

      {result && (
        <>
          <section className="rounded-3xl border border-forest-800/10 bg-white p-6 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-forest-800/60">Decision</p>
                <h2 className="mt-2 font-display text-3xl font-semibold text-forest-950">
                  {result.recommended_crop ? result.recommended_crop.replace(/_/g, ' ') : 'No confident recommendation'}
                </h2>
                <p className="mt-1 text-sm text-forest-800/70">
                  {result.recommended_crop
                    ? 'Ranked model output with the current evidence gates applied.'
                    : 'The system abstained; ranked outputs below are untrusted.'}
                </p>
              </div>
              <StatusPill status={result.decision_status} />
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" onClick={() => setShowEvidence((value) => !value)} aria-expanded={showEvidence}>
                {showEvidence ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {showEvidence ? 'Hide supporting examples' : 'Show supporting examples'}
              </button>
              <button type="button" className="btn-ghost" onClick={save}>
                <BookmarkPlus className="h-4 w-4" aria-hidden="true" /> Save to My Fields
              </button>
              <button type="button" className="btn-ghost" onClick={openProfitAdvisor}>
                <TrendingUp className="h-4 w-4" aria-hidden="true" /> Profit advisor
              </button>
              <button type="button" className="btn-ghost" onClick={openReport}>
                <FileText className="h-4 w-4" aria-hidden="true" /> Open report
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl bg-forest-100/60 p-4">
                <p className="text-xs uppercase tracking-wide text-forest-800/60">Top model probability</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-950">
                  {formatPercent(result.candidates[0]?.probability)}
                </p>
              </div>
              <div className="rounded-xl bg-forest-100/60 p-4">
                <p className="text-xs uppercase tracking-wide text-forest-800/60">Top-two margin</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-950">
                  {formatNumber(result.top_two_margin)}
                </p>
              </div>
              <div className="rounded-xl bg-forest-100/60 p-4">
                <p className="text-xs uppercase tracking-wide text-forest-800/60">Model version</p>
                <p className="mt-1 font-mono text-sm text-forest-950">{result.model_version}</p>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Ranked alternatives" subtitle="Top three crops from the model's probability vector">
              <div className="space-y-4">
                {result.candidates.map((candidate) => (
                  <div key={candidate.crop}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold capitalize text-forest-900">
                        {candidate.rank}. {candidate.crop.replace(/_/g, ' ')}
                        {!candidate.trusted && <span className="ml-2 text-xs text-red-600">untrusted model output</span>}
                      </span>
                      <span className="font-mono text-forest-800">{formatPercent(candidate.probability)}</span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-full bg-forest-100">
                      <div
                        className={`h-2.5 rounded-full ${candidate.trusted ? 'bg-forest-600' : 'bg-slate-400'}`}
                        style={{ width: `${Math.max(0, Math.min(100, candidate.probability * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5">
                <Note kind="warn">
                  A model probability is not a measured probability of crop survival, yield,
                  profitability or real-world agronomic suitability.
                </Note>
              </div>
            </Card>

            <div className="space-y-6">
              <Card title="Training-data support" subtitle="Range check plus scaled nearest-neighbour diagnostic">
                {support && (
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center gap-2">
                      {support.supported ? (
                        <CircleCheck className="h-5 w-5 text-forest-600" aria-hidden="true" />
                      ) : (
                        <CircleAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
                      )}
                      <span className="font-semibold">
                        {support.supported ? 'Comparable training examples found' : 'Few comparable training examples'}
                      </span>
                    </div>
                    <p className="text-forest-800/70">
                      Scaled distance {formatNumber(support.distance)} · gate {formatNumber(support.threshold)} ·{' '}
                      {support.neighbors_within_threshold} of 5 nearby rows within the gate.
                    </p>
                    <p className="text-forest-800/70">
                      Nearest training crops: {support.neighbor_labels.join(', ')}.
                    </p>
                    {support.out_of_range_features.length > 0 && (
                      <p className="text-amber-700">
                        Outside observed range: {support.out_of_range_features.join(', ')}.
                      </p>
                    )}
                  </div>
                )}
              </Card>

              <Card title="Perturbation stability" subtitle="Small bounded changes to all seven measurements">
                {result.stability ? (
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center gap-2">
                      {result.stability.label_retention_fraction >= minStability ? (
                        <ShieldCheck className="h-5 w-5 text-forest-600" aria-hidden="true" />
                      ) : (
                        <CircleSlash className="h-5 w-5 text-red-600" aria-hidden="true" />
                      )}
                      <span className="font-semibold">
                        Retains top crop in {formatPercent(result.stability.label_retention_fraction)} of {result.stability.simulations} simulations
                      </span>
                    </div>
                    <p className="text-forest-800/70">Crop switch rate: {formatPercent(result.stability.crop_switch_fraction)} · gate: {formatPercent(minStability)}</p>
                    <p className="text-xs text-forest-800/60">{result.stability.interpretation}</p>
                  </div>
                ) : (
                  <p className="text-sm text-forest-800/70">Stability was not computed for this request.</p>
                )}
              </Card>
            </div>
          </div>

          {(result.warnings.length > 0 || result.reason_codes.length > 0) && (
            <Card title="Why this decision" subtitle="Plain-language reasons and machine-readable codes">
              <ul className="space-y-2">
                {result.warnings.map((warning) => (
                  <li key={warning} className="flex gap-2 text-sm text-forest-900">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    {warning}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {result.reason_codes.map((code) => (
                  <span key={code} className="chip bg-forest-100 text-forest-800">{code}</span>
                ))}
              </div>
            </Card>
          )}

          {showEvidence && submittedValues && <EvidencePanel features={submittedValues} />}
        </>
      )}
    </div>
  );
}
