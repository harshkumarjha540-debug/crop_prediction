import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CircleAlert, CircleCheck, History, Sparkles } from 'lucide-react';
import { FeatureForm } from '../components/FeatureForm';
import { EvidenceGates, InputConditions, SuitabilityDefinition, ValidationContext } from '../components/RecommendationEvidence';
import { EmptyState, ErrorState, Loading, Meter, Note, StatusPill, Surface, formatNumber, formatPercent } from '../components/ui';
import { cropDetailsPath } from '../lib/cropKey';
import { confidenceSupported, reasonDetail } from '../lib/interpretation';
import { validateFeatureValues } from '../lib/validation';
import { useAnalysis } from '../state/AnalysisContext';
import { useAuth } from '../state/AuthContext';
import { useI18n } from '../i18n';
export function ClassifierPage() {
    const { metadata, metrics, features, setFeatures, prediction, predicting, predictionError, isStale, runPrediction, appLoading, appError, reloadApp, } = useAnalysis();
    const { user } = useAuth();
    const { t, crop } = useI18n();
    const [submitted, setSubmitted] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);
    const validation = validateFeatureValues(features ?? null, metadata);
    const showConfidence = confidenceSupported(prediction, metadata);
    const submit = async () => {
        setSubmitted(true);
        setSaveMessage(null);
        if (!validation.valid)
            return;
        const result = await runPrediction();
        if (result?.record_id) {
            setSaveMessage('Prediction saved to your history.');
        }
    };
    return (<div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Surface kicker={t('Step 1 · Supported inputs')} title={t('Field measurements')} description={t('The seven features the saved model was trained on. N, P and K use the dataset nutrient scale because the source does not document an absolute unit.')} action={<Link className="text-xs font-semibold text-forest-700 underline" to="/help">{t('How to use')}</Link>}>
        {appLoading && <Loading rows={4} label={t('Loading feature definitions…')}/>}
        {appError && <ErrorState error={appError} onRetry={reloadApp}/>}
        {metadata && features && (<>
            <FeatureForm values={features} onChange={setFeatures} disabled={predicting}/>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-primary" onClick={submit} disabled={predicting || !validation.valid}>
                {predicting ? t('Running model…') : t('Get recommendation')}
                {!predicting && <ArrowRight className="h-4 w-4" aria-hidden="true"/>}
              </button>
              <Link to="/history" className="btn-secondary">
                <History className="h-4 w-4" aria-hidden="true"/> {t('My history')}
              </Link>
              {submitted && !validation.valid && (<span className="text-xs font-medium text-red-800">{t('Fix the highlighted inputs to continue.')}</span>)}
              {isStale && prediction && !predicting && (<span className="pill bg-clay-100 text-clay-700">{t('Inputs changed · rerun to update')}</span>)}
            </div>
            {saveMessage ? (<p className="mt-3 text-sm text-forest-700" role="status">{saveMessage}</p>) : null}
            {user ? (<p className="mt-2 text-xs text-forest-800/60">{t('Signed in as')} {user.email}. {t('Recommendations are saved to your account.')}</p>) : null}
          </>)}
      </Surface>

      <Surface kicker={t('Step 2 · Model output')} title={t('Classification result')} description={t('A crop is shown only when the decision gates permit it. Confidence is withheld unless support, separation and stability evidence all pass.')}>
        {predictionError && <ErrorState error={predictionError} onRetry={() => void runPrediction()}/>}

        {!predictionError && !prediction && (<EmptyState title={t('No result yet')} description={t('Enter the seven measurements and run the classifier. No placeholder or demo prediction is shown.')} action={<button type="button" className="btn-primary" onClick={() => void runPrediction()} disabled={predicting || !features}>
                {t('Run with current inputs')}
              </button>}/>)}

        {prediction && !predictionError && (<div className="space-y-5">
            <div className={`rounded-[20px] border p-5 ${prediction.decision_status === 'recommendation_available'
                ? 'border-forest-600/25 bg-forest-50'
                : prediction.decision_status === 'caution'
                    ? 'border-clay-500/35 bg-clay-100/60'
                    : 'border-red-700/25 bg-red-50/70'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">
                    {prediction.decision_status === 'abstain' ? t('Decision withheld') : t('Predicted crop')}
                  </p>
                  <p className="mt-1.5 font-display text-[36px] leading-tight font-semibold capitalize text-forest-950">
                    {prediction.recommended_crop
                ? crop(prediction.recommended_crop)
                : t('Insufficient evidence for a confident recommendation')}
                  </p>
                  {prediction.recommended_crop && (<Link className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-forest-800 underline" to={cropDetailsPath(prediction.recommended_crop)} state={{ from: '/classify' }}>
                      {t('View Details')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/>
                    </Link>)}
                </div>
                <StatusPill status={prediction.decision_status}/>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-forest-900/10 bg-white/80 px-3.5 py-3">
                  <p className="eyebrow">{t('Calibrated model probability')}</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-forest-950">
                    {showConfidence ? formatPercent(prediction.candidates[0]?.probability) : t('Withheld')}
                  </p>
                  <p className="mt-1 text-[11px] text-forest-800/60">
                    {showConfidence
                ? t('Supported by the validation-selected gates and data-support check.')
                : t('Gates have not all passed; the number would overstate the evidence.')}
                  </p>
                </div>
                <div className="rounded-xl border border-forest-900/10 bg-white/80 px-3.5 py-3">
                  <p className="eyebrow">{t('Top-two separation')}</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-forest-950">
                    {formatNumber(prediction.top_two_margin, 3)}
                  </p>
                  <p className="mt-1 text-[11px] text-forest-800/60">
                    {t('Gate: ≥ {gate}', { gate: formatNumber(metadata?.abstention_thresholds.min_margin ?? 0, 2) })}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <p className="eyebrow mb-2">{t('Ranked model outputs')}</p>
              <div className="space-y-2.5">
                {prediction.candidates.map((candidate) => (<div key={candidate.crop} className="rounded-xl border border-forest-900/10 bg-white px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold capitalize text-forest-950">
                        {candidate.rank === 1 && <Sparkles className="h-3.5 w-3.5 text-clay-600" aria-hidden="true"/>}
                        <span className="truncate">{crop(candidate.crop)}</span>
                        <Link className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest-700 underline" to={cropDetailsPath(candidate.crop)} state={{ from: '/classify' }}>
                          {t('View Details')} <ArrowRight className="h-3 w-3" aria-hidden="true"/>
                        </Link>
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-forest-800">
                        {showConfidence && candidate.trusted ? formatPercent(candidate.probability) : t('Withheld')}
                      </span>
                    </div>
                    <div className="mt-2">
                      <Meter value={showConfidence && candidate.trusted ? candidate.probability : 0}/>
                    </div>
                    {!candidate.trusted && (<p className="mt-1.5 text-[11px] font-medium text-red-800">
                        {t(candidate.display_note ?? 'Untrusted model output')}
                      </p>)}
                  </div>))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="surface-muted p-4">
                <div className="flex items-center gap-2">
                  {prediction.data_support.supported ? (<CircleCheck className="h-4 w-4 text-forest-700" aria-hidden="true"/>) : (<CircleAlert className="h-4 w-4 text-red-800" aria-hidden="true"/>)}
                  <p className="text-sm font-semibold text-forest-950">{t('Data support')}</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-forest-800/70">
                  {t('Distance {distance} vs gate {gate} · {count} nearby labelled rows · conflict {conflict}', {
                distance: formatNumber(prediction.data_support.distance, 2),
                gate: formatNumber(prediction.data_support.threshold, 2),
                count: prediction.data_support.neighbors_within_threshold,
                conflict: formatPercent(prediction.data_support.neighbor_conflict, 0),
            })}
                </p>
              </div>
              <div className="surface-muted p-4">
                <div className="flex items-center gap-2">
                  <CircleCheck className="h-4 w-4 text-forest-700" aria-hidden="true"/>
                  <p className="text-sm font-semibold text-forest-950">{t('Small-change stability')}</p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-forest-800/70">
                  {prediction.stability
                ? t('{retention} label retention across {count} perturbations. Gate: ≥ {gate}.', {
                    retention: formatPercent(prediction.stability.label_retention_fraction, 0),
                    count: prediction.stability.simulations,
                    gate: formatPercent(metadata?.abstention_thresholds.min_stability ?? 0, 0),
                })
                : t('Stability test was not run.')}
                </p>
              </div>
            </div>

            <div>
              <p className="eyebrow mb-2">{t('Why this decision')}</p>
              <div className="space-y-2">
                {prediction.warnings.length ? (prediction.warnings.map((warning) => (<p key={warning} className="text-xs leading-relaxed text-forest-800/80">• {t(warning)}</p>))) : (<p className="text-xs text-forest-800/70">{t('No gate triggered a warning for this input.')}</p>)}
              </div>
              {prediction.reason_codes.length > 0 && (<div className="mt-3 flex flex-wrap gap-1.5">
                  {prediction.reason_codes.map((code) => (<span key={code} className="pill bg-red-50 text-red-800" title={reasonDetail(code).detail}>
                      {code}
                    </span>))}
                </div>)}
            </div>

            {prediction.decision_status !== 'recommendation_available' && (<Note kind="warn">
                <strong>{t('Insufficient evidence for a confident recommendation.')}</strong>{' '}
                {t('The ranked outputs above are model signals only; see')}{' '}
                <Link className="font-semibold underline" to="/guidance">{t('When to abstain')}</Link>{' '}
                {t('for the gates and their validation provenance.')}
              </Note>)}
          </div>)}
      </Surface>
      </div>

      {metadata && features && (<>
        <SuitabilityDefinition metadata={metadata}/>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <InputConditions metadata={metadata} features={features}/>
          <EvidenceGates metadata={metadata} prediction={prediction}/>
        </div>
      </>)}

      <ValidationContext metrics={metrics}/>
    </div>);
}
