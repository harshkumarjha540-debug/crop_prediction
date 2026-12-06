import { Link } from 'react-router-dom';
import { ArrowRight, CircleAlert, CircleCheck, History, Info, Layers3, LogIn, Sprout } from 'lucide-react';
import { EmptyState, ErrorState, Loading, Meter, Note, StatusPill, Surface, formatNumber, formatPercent } from '../components/ui';
import { cropDetailsPath } from '../lib/cropKey';
import { confidenceSupported, reasonDetail } from '../lib/interpretation';
import { FEATURE_KEYS, formatMeasurement, outOfObservedRange } from '../lib/validation';
import { useAnalysis } from '../state/AnalysisContext';
import { useAuth } from '../state/AuthContext';
import { useI18n } from '../i18n';
export function DashboardPage() {
    const { metadata, metrics, features, prediction, appLoading, appError, reloadApp, isStale } = useAnalysis();
    const { user, latestRecommendation, authLoading } = useAuth();
    const { t, crop, feature } = useI18n();
    const showConfidence = confidenceSupported(prediction, metadata);
    const unusual = features ? outOfObservedRange(features, metadata) : [];
    const gates = prediction && metadata
        ? [
            {
                name: t('Model probability'),
                observed: showConfidence ? formatPercent(prediction.candidates[0]?.probability) : t('Withheld'),
                gate: `≥ ${formatPercent(metadata.abstention_thresholds.min_probability, 0)}`,
                passed: showConfidence,
                ratio: showConfidence ? (prediction.candidates[0]?.probability ?? 0) : null,
                note: t('Shown only after all gates pass.'),
            },
            {
                name: t('Top-two separation'),
                observed: formatNumber(prediction.top_two_margin, 3),
                gate: `≥ ${formatNumber(metadata.abstention_thresholds.min_margin, 2)}`,
                passed: prediction.top_two_margin >= metadata.abstention_thresholds.min_margin,
                ratio: Math.min(1, prediction.top_two_margin / Math.max(metadata.abstention_thresholds.min_margin, 0.01)),
            },
            {
                name: t('Local training support'),
                observed: t('{count} neighbours', { count: prediction.data_support.neighbors_within_threshold }),
                gate: `≥ ${metadata.abstention_thresholds.min_neighbors}`,
                passed: prediction.data_support.neighbors_within_threshold >= metadata.abstention_thresholds.min_neighbors,
                ratio: Math.min(1, prediction.data_support.neighbors_within_threshold /
                    Math.max(metadata.abstention_thresholds.min_neighbors, 1)),
            },
            {
                name: t('Neighbour conflict'),
                observed: formatPercent(prediction.data_support.neighbor_conflict, 0),
                gate: `≤ ${formatPercent(metadata.abstention_thresholds.max_neighbor_conflict, 0)}`,
                passed: prediction.data_support.neighbor_conflict <= metadata.abstention_thresholds.max_neighbor_conflict,
                ratio: 1 - prediction.data_support.neighbor_conflict,
            },
            {
                name: t('Small-change stability'),
                observed: prediction.stability ? formatPercent(prediction.stability.label_retention_fraction, 0) : '—',
                gate: `≥ ${formatPercent(metadata.abstention_thresholds.min_stability, 0)}`,
                passed: prediction.stability
                    ? prediction.stability.label_retention_fraction >= metadata.abstention_thresholds.min_stability
                    : false,
                ratio: prediction.stability?.label_retention_fraction ?? null,
                note: t('Simulation, not accuracy.'),
            },
        ]
        : [];
    if (appLoading) {
        return (<Surface kicker={t('Loading')} title={t('Preparing suitability evidence')}>
        <Loading rows={5} label={t('Loading model metadata and validation metrics…')}/>
      </Surface>);
    }
    if (appError)
        return <ErrorState error={appError} onRetry={reloadApp}/>;
    if (!metadata || !features)
        return <ErrorState message={t('Model metadata did not include feature definitions.')}/>;
    return (<div className="space-y-6">
      <section className="surface overflow-hidden p-6 md:p-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div>
            <p className="eyebrow">{t('AgriSense dashboard')}</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-forest-950 md:text-4xl">
              {t('Crop recommendations backed by your soil and weather inputs')}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-forest-800/75 md:text-base">
              {t('Enter your field measurements, get a model-based crop recommendation, and keep a personal history of past submissions. Recommendations are decision support only and should be verified against local conditions.')}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/recommend" className="btn-primary">
                <Sprout className="h-4 w-4" aria-hidden="true"/> {t('Get Crop Recommendation')}
              </Link>
              {!authLoading && !user ? (<Link to="/login" className="btn-secondary">
                  <LogIn className="h-4 w-4" aria-hidden="true"/> {t('Login')}
                </Link>) : null}
              {user ? (<Link to="/history" className="btn-secondary">
                  <History className="h-4 w-4" aria-hidden="true"/> {t('My History')}
                </Link>) : null}
            </div>
          </div>

          <div className="surface-muted p-5">
            <p className="eyebrow">{t(user ? 'Signed in' : 'Guest access')}</p>
            {authLoading ? <p className="mt-3 text-sm text-forest-800/70">{t('Checking your account…')}</p> : null}
            {!authLoading && !user ? (<>
                <p className="mt-2 text-sm text-forest-800/80">
                  {t('You can browse the dashboard as a guest. Log in to submit recommendations and save your history.')}
                </p>
                <p className="mt-4 text-xs text-forest-800/60">
                  {t('Clicking “Get Crop Recommendation” will ask you to sign in before submitting inputs.')}
                </p>
              </>) : null}
            {!authLoading && user ? (<>
                <p className="mt-2 font-display text-2xl font-semibold text-forest-950">{t('Welcome,')} {user.name}</p>
                <p className="mt-1 text-sm text-forest-800/70">{user.email}</p>
                <div className="mt-4 rounded-xl border border-forest-900/10 bg-white p-4">
                  <p className="eyebrow">{t('Latest recommendation')}</p>
                  {latestRecommendation ? (<div className="mt-2 space-y-1 text-sm text-forest-800/80">
                      <p>
                        <span className="font-semibold text-forest-950">{t('Crop:')}</span>{' '}
                        {latestRecommendation.predicted_crop ?? t('No confident recommendation')}
                      </p>
                      <p>
                        <span className="font-semibold text-forest-950">{t('Status:')}</span>{' '}
                        <StatusPill status={latestRecommendation.decision_status} />
                      </p>
                      <p>
                        <span className="font-semibold text-forest-950">{t('Top probability:')}</span>{' '}
                        {formatPercent(latestRecommendation.top_probability)}
                      </p>
                      <p className="text-xs text-forest-800/60">
                        {new Date(latestRecommendation.created_at).toLocaleString()}
                      </p>
                    </div>) : (<p className="mt-2 text-sm text-forest-800/70">{t('No recommendations saved yet.')}</p>)}
                </div>
              </>) : null}
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Surface kicker={t('Primary prediction')} title={t('Current crop evidence')} description={prediction ? `${t('Model')} ${prediction.model_version}` : t('No classification has been run for these inputs yet.')} action={prediction ? <StatusPill status={prediction.decision_status}/> : undefined}>
          {isStale && prediction && (<div className="mb-4">
              <Note kind="warn">{t('Inputs changed since this result. Rerun the classifier before using it.')}</Note>
            </div>)}

          {!prediction ? (<EmptyState title={t('Awaiting a classification')} description={t('Run the classifier on the current measurements to assemble the prediction, support and stability evidence.')} action={<Link to="/recommend" className="btn-primary">
                  {t('Go to recommendation form')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true"/>
                </Link>}/>) : (<div className="space-y-5">
              <div className="rounded-[22px] border border-forest-900/10 bg-forest-950 p-6 text-parchment">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-clay-200">
                  {prediction.decision_status === 'abstain' ? t('Decision withheld') : t('Model selection')}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="font-display text-[38px] leading-[1.05] font-semibold capitalize md:text-[46px]">
                    {prediction.recommended_crop
                ? crop(prediction.recommended_crop)
                : t('Insufficient evidence for a confident recommendation')}
                  </p>
                  {prediction.recommended_crop && (<Link className="inline-flex items-center gap-1 text-xs font-semibold text-parchment underline" to={cropDetailsPath(prediction.recommended_crop)} state={{ from: '/' }}>
                      {t('View Details')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/>
                    </Link>)}
                </div>
                <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-parchment/15 pt-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-parchment/60">{t('Model probability')}</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold">
                      {showConfidence ? formatPercent(prediction.candidates[0]?.probability) : t('Withheld')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-parchment/60">{t('Support distance')}</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold">
                      {formatNumber(prediction.data_support.distance, 2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-parchment/60">{t('Stability')}</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold">
                      {prediction.stability ? formatPercent(prediction.stability.label_retention_fraction, 0) : '—'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="surface-muted p-4">
                  <div className="flex items-center gap-2">
                    {prediction.data_support.supported ? (<CircleCheck className="h-4 w-4 text-forest-700" aria-hidden="true"/>) : (<CircleAlert className="h-4 w-4 text-red-800" aria-hidden="true"/>)}
                    <p className="text-sm font-semibold text-forest-950">{t('Resembles training examples')}</p>
                  </div>
                  <p className="mt-1.5 text-xs text-forest-800/65">
                    {prediction.data_support.supported
                ? t('Within the scaled-distance gate learned from training rows.')
                : t('Outside the scaled-distance gate learned from training rows.')}
                  </p>
                </div>
                <div className="surface-muted p-4">
                  <div className="flex items-center gap-2">
                    <Layers3 className="h-4 w-4 text-forest-700" aria-hidden="true"/>
                    <p className="text-sm font-semibold text-forest-950">{t('Decision reason codes')}</p>
                  </div>
                  <p className="mt-1.5 text-xs text-forest-800/65">
                    {prediction.reason_codes.length
                ? prediction.reason_codes.map((code) => reasonDetail(code).title).join(' · ')
                : t('No decision gate triggered a warning.')}
                  </p>
                </div>
              </div>
            </div>)}
        </Surface>

        <Surface kicker={t('Definition')} title={t('What “suitability” means here')}>
          <div className="space-y-4 text-sm leading-relaxed text-forest-800/80">
            <p>
              {t('This dashboard reports')} <strong>{t('evidence for a model recommendation')}</strong>
              {t(', not an agronomic suitability score. The source dataset contains historical crop labels, not field trials, yield or survival outcomes.')}
            </p>
            <div className="surface-muted p-4">
              <p className="eyebrow">{t('Documented calculation')}</p>
              <p className="mt-2 text-xs leading-relaxed">
                {t('A recommendation is available only when the calibrated model probability, top-two margin, local training support, neighbour agreement and small-change stability all pass gates selected on the validation partition.')}{' '}
                {t('Any severe gate produces “Insufficient evidence for a confident recommendation”.')}
              </p>
            </div>
            <Note kind="warn">
              {t('A high model probability is not proof that a crop will suit a real field. Verify measurements locally and treat this as decision support only.')}
            </Note>
            <p className="text-xs text-forest-800/60">
              {t('Gates: probability ≥ {probability} · margin ≥ {margin} · stability ≥ {stability}.', {
            probability: formatPercent(metadata.abstention_thresholds.min_probability, 0),
            margin: formatNumber(metadata.abstention_thresholds.min_margin, 2),
            stability: formatPercent(metadata.abstention_thresholds.min_stability, 0),
        })}{' '}
              {t(metadata.abstention_note)}
            </p>
          </div>
        </Surface>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Surface kicker={t('Input conditions')} title={t('Measurements behind this view')}>
          <div className="overflow-x-auto">
            <table className="data-table min-w-[540px]">
              <thead>
                <tr>
                  <th>{t('Feature')}</th>
                  <th>{t('Value')}</th>
                  <th>{t('Observed training range')}</th>
                  <th>{t('Position')}</th>
                </tr>
              </thead>
              <tbody>
                {FEATURE_KEYS.map((key) => {
            const range = metadata.dataset.profile.feature_ranges[key];
            const position = range
                ? Math.min(1, Math.max(0, (features[key] - range[0]) / (range[1] - range[0] || 1)))
                : 0;
            return (<tr key={key}>
                      <td className="font-medium">{feature(key)}</td>
                      <td className="tabular-nums">
                        {formatMeasurement(features[key])}{' '}
                        <span className="text-xs text-forest-800/50">{metadata.feature_meta[key].unit}</span>
                      </td>
                      <td className="tabular-nums text-forest-800/70">
                        {range ? `${formatMeasurement(range[0], 1)} – ${formatMeasurement(range[1], 1)}` : '—'}
                      </td>
                      <td className="w-32">
                        <Meter value={range ? position : null} tone={unusual.includes(key) ? 'clay' : 'forest'}/>
                      </td>
                    </tr>);
        })}
              </tbody>
            </table>
          </div>
          {unusual.length > 0 && (<div className="mt-4">
              <Note kind="warn">
                {t('Outside the observed training range: {features}. These values were not clipped; the support detector evaluates them as submitted.', {
                features: unusual.map((key) => feature(key)).join(', '),
            })}
              </Note>
            </div>)}
        </Surface>

        <Surface kicker={t('Evidence gates')} title={t('Why the decision was accepted or withheld')}>
          {gates.length === 0 ? (<EmptyState title={t('No gates evaluated')} description={t('Run a classification to compare observed evidence with the validation-selected gates.')} action={<Link to="/recommend" className="btn-secondary">
                  {t('Go to recommendation form')}
                </Link>}/>) : (<div className="space-y-3">
              {gates.map((gate) => (<div key={gate.name} className="rounded-xl border border-forest-900/10 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-forest-950">{gate.name}</span>
                    <span className={`pill ${gate.passed ? 'bg-forest-100 text-forest-800' : 'bg-red-50 text-red-800'}`}>
                      {gate.passed ? t('Pass') : t('Fail')}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-forest-800/65">
                    <span>{gate.observed}</span>
                    <span>{t('gate {gate}', { gate: gate.gate })}</span>
                  </div>
                  <div className="mt-2">
                    <Meter value={gate.ratio} tone={gate.passed ? 'forest' : 'red'}/>
                  </div>
                  {gate.note && <p className="mt-1.5 text-[10px] text-forest-800/50">{gate.note}</p>}
                </div>))}
            </div>)}
        </Surface>
      </div>

      <Surface kicker={t('Validation context')} title={t('How this model was checked')}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="surface-muted p-4">
            <p className="eyebrow">{t('Held-out macro F1')}</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
              {formatPercent(metrics?.test?.macro_f1)}
            </p>
            <p className="mt-1 text-[11px] text-forest-800/60">
              {t('{count} labelled test rows', { count: metrics?.test?.samples ?? '—' })}
            </p>
          </div>
          <div className="surface-muted p-4">
            <p className="eyebrow">{t('Multiclass Brier')}</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
              {formatNumber(metrics?.test?.multiclass_brier, 3)}
            </p>
            <p className="mt-1 text-[11px] text-forest-800/60">{t('Calibration check on the held-out partition')}</p>
          </div>
          <div className="surface-muted p-4">
            <p className="eyebrow">{t('Recommendation coverage')}</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
              {formatPercent(metrics?.abstention_test?.coverage)}
            </p>
            <p className="mt-1 text-[11px] text-forest-800/60">{t('Held-out rows accepted by the gates')}</p>
          </div>
          <div className="surface-muted p-4">
            <p className="eyebrow">{t('Error among accepted')}</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
              {formatPercent(metrics?.abstention_test?.error_rate_among_accepted, 2)}
            </p>
            <p className="mt-1 text-[11px] text-forest-800/60">{t('Descriptive of this split, not a field risk level')}</p>
          </div>
        </div>
        <div className="mt-4 flex items-start gap-2 text-xs text-forest-800/60">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>
          <span>{metrics?.abstention_test?.note ?? t('Validation metrics describe this dataset split only.')}</span>
        </div>
      </Surface>
    </div>);
}
