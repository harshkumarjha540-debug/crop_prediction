import { AlertTriangle, ArrowRight, CircleCheck, Info, ShieldAlert } from 'lucide-react';
import { ErrorState, Loading, Meter, Note, Stat, StatusPill, Surface, formatNumber, formatPercent } from '../components/ui';
import { reasonDetail } from '../lib/interpretation';
import { useAnalysis } from '../state/AnalysisContext';
import { useI18n } from '../i18n';
const HANDLING = [
    {
        titleKey: 'Low model confidence',
        triggerKey: 'Calibrated probability below the validation-selected minimum.',
        handlingKey: 'Abstain; withhold the probability and show the threshold that failed.',
        evidenceKey: 'Validation-selected min_probability gate',
    },
    {
        titleKey: 'Close predictions',
        triggerKey: 'Top-two probability margin below the selected minimum.',
        handlingKey: 'Abstain; ranked crops remain visible only as untrusted model signals.',
        evidenceKey: 'Validation-selected min_margin gate',
    },
    {
        titleKey: 'Unfamiliar measurements',
        triggerKey: 'Outside observed training range or beyond scaled support distance / sparse / conflicting neighbours.',
        handlingKey: 'Flag the exact features and abstain when training support is weak.',
        evidenceKey: 'Training-only support detector + out-of-range check',
    },
    {
        titleKey: 'Insufficient or invalid data',
        triggerKey: 'Missing, non-numeric or physically impossible measurement.',
        handlingKey: 'Block the request in the form and enforce the same rule in the API with HTTP 422.',
        evidenceKey: 'Shared physical bounds in Pydantic schema and frontend validation',
    },
    {
        titleKey: 'Unstable prediction',
        triggerKey: 'Small bounded perturbations change the predicted crop too often.',
        handlingKey: 'Abstain; report retention and the simulation method, never call it accuracy.',
        evidenceKey: 'Validation-selected min_stability gate + hypothetical simulations',
    },
];
const REASON_ORDER = [
    'LOW_MODEL_PROBABILITY',
    'AMBIGUOUS_TOP_TWO',
    'OUT_OF_TRAINING_RANGE',
    'LOW_DATA_SUPPORT',
    'SPARSE_LOCAL_NEIGHBORS',
    'CONFLICTING_LOCAL_LABELS',
    'UNSTABLE_UNDER_PERTURBATION',
];
export function GuidancePage() {
    const { metadata, metrics, prediction, appLoading, appError, reloadApp, runPrediction, features, predicting } = useAnalysis();
    const { t, crop } = useI18n();
    if (appLoading) {
        return (<Surface kicker={t('Loading')} title={t('Preparing uncertainty guidance')}>
        <Loading rows={4} label={t('Loading decision gates and held-out evidence…')}/>
      </Surface>);
    }
    if (appError)
        return <ErrorState error={appError} onRetry={reloadApp}/>;
    if (!metadata)
        return <ErrorState message={t('Model metadata is unavailable.')}/>;
    const counts = metrics?.abstention_test?.reason_code_counts ?? {};
    const observed = REASON_ORDER.map((code) => ({
        code,
        ...reasonDetail(code),
        count: Number(counts[code] ?? 0),
    })).filter((row) => row.count > 0);
    const maxCount = Math.max(1, ...observed.map((row) => row.count));
    return (<div className="space-y-6">
      <Surface kicker={t('Decision policy')} title={t('When the system refuses to recommend')} description={t('The system is designed to say “Insufficient evidence for a confident recommendation” rather than defend a weak model output.')}>
        <div className={`rounded-[22px] border p-5 ${prediction?.decision_status === 'abstain'
            ? 'border-red-700/25 bg-red-50/80'
            : 'border-forest-600/25 bg-forest-50'}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">{t('Current classifier state')}</p>
              <p className="mt-1.5 font-display text-[28px] font-semibold text-forest-950">
                {!prediction
            ? t('No prediction has been run')
            : prediction.recommended_crop
                ? crop(prediction.recommended_crop)
                : t('Insufficient evidence for a confident recommendation')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-forest-800/70">
                {prediction
            ? t('{count} decision gate(s) triggered on the current measurements.', {
                count: prediction.reason_codes.length,
            })
            : t('Run the classifier on the shared measurements to see the live decision state.')}
              </p>
            </div>
            {prediction && <StatusPill status={prediction.decision_status}/>}
          </div>
          {prediction && prediction.reason_codes.length > 0 && (<div className="mt-4 flex flex-wrap gap-1.5">
              {prediction.reason_codes.map((code) => (<span key={code} className="pill bg-white text-red-800">
                  {t(reasonDetail(code).title)}
                </span>))}
            </div>)}
          <div className="mt-5">
            <button type="button" className="btn-primary" onClick={() => void runPrediction()} disabled={predicting || !features}>
              {predicting ? t('Checking…') : t('Check current measurements')}
              {!predicting && <ArrowRight className="h-4 w-4" aria-hidden="true"/>}
            </button>
          </div>
        </div>

        <div className="mt-5">
          <Note kind="warn">
            <strong>{t('Insufficient evidence for a confident recommendation')}</strong>{' '}
            {t('is not a diagnosis of the field. It means one or more empirical gates failed, so the model output must not be presented as an actionable recommendation.')}
          </Note>
        </div>
      </Surface>

      <Surface kicker={t('Handling rules')} title={t('Five uncertainty situations')}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {HANDLING.map((item) => (<div key={item.titleKey} className="surface-muted flex flex-col p-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-clay-600" aria-hidden="true"/>
                <p className="font-semibold text-forest-950">{t(item.titleKey)}</p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-forest-800/75">
                <span className="font-semibold">{t('Trigger:')} </span>
                {t(item.triggerKey)}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-forest-800/75">
                <span className="font-semibold">{t('Handling:')} </span>
                {t(item.handlingKey)}
              </p>
              <p className="mt-auto pt-3 text-[11px] font-medium text-forest-600">{t(item.evidenceKey)}</p>
            </div>))}
          <div className="flex flex-col justify-center rounded-[18px] border border-forest-600/25 bg-forest-100/60 p-4">
            <CircleCheck className="h-5 w-5 text-forest-700" aria-hidden="true"/>
            <p className="mt-2 font-semibold text-forest-950">{t('When all gates pass')}</p>
            <p className="mt-1 text-xs leading-relaxed text-forest-800/75">
              {t('A crop name and calibrated probability are displayed, with the support and stability evidence that permitted the recommendation.')}
            </p>
          </div>
        </div>
      </Surface>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <Surface kicker={t('Validation provenance')} title={t('Observed gate triggers on the held-out test set')} description={t('Counts come from models/metrics.json; they are descriptive of this dataset split only.')}>
          {observed.length === 0 ? (<div className="flex items-start gap-2 text-sm text-forest-800/70">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>
              {t('No held-out abstention reasons were recorded in the saved metrics artifact.')}
            </div>) : (<div className="space-y-3">
              {observed.map((row) => (<div key={row.code} className="rounded-xl border border-forest-900/10 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-forest-950">{t(row.title)}</p>
                      <p className="mt-1 text-xs leading-relaxed text-forest-800/65">{t(row.detail)}</p>
                    </div>
                    <span className="shrink-0 font-display text-lg font-semibold tabular-nums text-clay-700">
                      {row.count}
                    </span>
                  </div>
                  <div className="mt-2">
                    <Meter value={row.count / maxCount} tone="clay"/>
                  </div>
                </div>))}
            </div>)}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Stat label={t('Coverage')} value={formatPercent(metrics?.abstention_test?.coverage)} hint={t('Held-out rows accepted by the gates')}/>
            <Stat label={t('Error among accepted')} value={formatPercent(metrics?.abstention_test?.error_rate_among_accepted, 2)} hint={t('Not a real-world risk estimate')} tone="muted"/>
          </div>
        </Surface>

        <Surface kicker={t('Frozen gates')} title={t('Validation-selected thresholds')}>
          <div className="space-y-2.5">
            {[
            ['min_probability', metadata.abstention_thresholds.min_probability, 'Calibrated top probability'],
            ['min_margin', metadata.abstention_thresholds.min_margin, 'Top-two separation'],
            ['min_neighbors', metadata.abstention_thresholds.min_neighbors, 'Nearby labelled rows'],
            ['max_neighbor_conflict', metadata.abstention_thresholds.max_neighbor_conflict, 'Local label conflict'],
            ['min_stability', metadata.abstention_thresholds.min_stability, 'Small-change label retention'],
        ].map(([key, value, label]) => (<div key={String(key)} className="flex items-center justify-between gap-3 border-b border-forest-900/10 pb-2">
                <div>
                  <p className="text-sm font-medium text-forest-950">{t(String(label))}</p>
                  <p className="font-mono text-[11px] text-forest-800/50">{String(key)}</p>
                </div>
                <span className="font-display text-lg font-semibold tabular-nums text-forest-950">
                  {String(key) === 'min_probability' || String(key) === 'max_neighbor_conflict' || String(key) === 'min_stability'
                ? formatPercent(Number(value), 0)
                : formatNumber(Number(value), 2)}
                </span>
              </div>))}
          </div>
          <div className="mt-4 space-y-3">
            <Note kind="warn">
              {t(metadata.abstention_note)} {t('These are empirical gates, not agronomic limits or measured risk levels.')}
            </Note>
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-forest-800/60">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true"/>
              {t('Heuristic boundary: physical validation (N/P/K/rainfall ≥ 0, humidity 0–100%, pH 0–14) uses documented physical constraints; the support distance and simulation-size caps are implementation limits recorded in model metadata, not proven field thresholds.')}
            </p>
          </div>
        </Surface>
      </div>

      <Surface kicker={t('Scientific boundary')} title={t('What this evidence cannot establish')}>
        <div className="grid gap-4 md:grid-cols-2">
          {(metadata.limitations ?? []).map((item) => (<div key={item} className="surface-muted flex gap-2.5 p-4 text-xs leading-relaxed text-forest-800/75">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-clay-600" aria-hidden="true"/>
              {t(item)}
            </div>))}
        </div>
        <div className="mt-4">
          <Note>
            {t('A recommendation from this system is a classification result. Confirm local measurements and consult a local agronomist before making planting or input decisions.')}
          </Note>
        </div>
      </Surface>
    </div>);
}
