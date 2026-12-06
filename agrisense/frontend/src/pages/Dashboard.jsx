import { Link } from 'react-router-dom';
import {
    ArrowRight,
    CircleAlert,
    CircleCheck,
    FlaskConical,
    History,
    HelpCircle,
    Layers3,
    LogIn,
    MapPin,
    Sparkles,
    Sprout,
} from 'lucide-react';
import { EmptyState, ErrorState, Loading, Note, StatusPill, Surface, formatNumber, formatPercent } from '../components/ui';
import { cropDetailsPath } from '../lib/cropKey';
import { confidenceSupported, reasonDetail } from '../lib/interpretation';
import { useAnalysis } from '../state/AnalysisContext';
import { useAuth } from '../state/AuthContext';
import { useI18n } from '../i18n';

export function DashboardPage() {
    const { metadata, prediction, appLoading, appError, reloadApp, isStale } = useAnalysis();
    const { user, latestRecommendation, authLoading } = useAuth();
    const { t, crop } = useI18n();
    const showConfidence = confidenceSupported(prediction, metadata);

    if (appLoading) {
        return (<Surface kicker={t('Loading')} title={t('Preparing suitability evidence')}>
        <Loading rows={5} label={t('Loading model metadata and validation metrics…')}/>
      </Surface>);
    }
    if (appError)
        return <ErrorState error={appError} onRetry={reloadApp}/>;
    if (!metadata)
        return <ErrorState message={t('Model metadata did not include feature definitions.')}/>;

    const quickLinks = [
        {
            to: '/recommend',
            title: t('Crop recommendation'),
            description: t('Enter soil and weather measurements to get a model-backed recommendation with evidence gates.'),
            icon: Sprout,
            tone: 'bg-forest-800 text-parchment',
        },
        {
            to: '/location',
            title: t('Find crops by area'),
            description: t('Browse districts and inspect location context before choosing what to plant.'),
            icon: MapPin,
            tone: 'bg-clay-100 text-clay-700',
        },
        {
            to: '/fertilizer',
            title: t('Fertilizer guidance'),
            description: t('Get nutrient guidance and weather timing for the selected crop.'),
            icon: FlaskConical,
            tone: 'bg-forest-100 text-forest-700',
        },
    ];

    return (<div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[26px] border border-forest-900/20 bg-forest-950 p-6 text-parchment shadow-card md:p-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-24 -top-28 h-80 w-80 rounded-full bg-forest-600/30 blur-3xl"/>
          <div className="absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-clay-500/25 blur-3xl"/>
        </div>
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-parchment/20 bg-parchment/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-parchment/85">
              <Sparkles className="h-3.5 w-3.5 text-clay-200" aria-hidden="true"/>
              {t('AgriSense dashboard')}
            </span>
            <h2 className="mt-4 max-w-2xl font-display text-3xl font-semibold leading-[1.1] tracking-tight text-white md:text-[42px]">
              {t('Crop recommendations backed by your soil and weather inputs')}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-parchment/70 md:text-base">
              {t('Enter your field measurements, get a model-based crop recommendation, and keep a personal history of past submissions. Recommendations are decision support only and should be verified against local conditions.')}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/recommend" className="inline-flex items-center gap-2 rounded-xl bg-clay-500 px-5 py-2.5 text-sm font-semibold text-forest-950 transition-colors hover:bg-clay-200">
                <Sprout className="h-4 w-4" aria-hidden="true"/> {t('Get Crop Recommendation')}
              </Link>
              {!authLoading && !user ? (<Link to="/login" className="inline-flex items-center gap-2 rounded-xl border border-parchment/25 bg-parchment/5 px-4 py-2.5 text-sm font-semibold text-parchment transition-colors hover:bg-parchment/10">
                  <LogIn className="h-4 w-4" aria-hidden="true"/> {t('Login')}
                </Link>) : null}
              {user ? (<Link to="/history" className="inline-flex items-center gap-2 rounded-xl border border-parchment/25 bg-parchment/5 px-4 py-2.5 text-sm font-semibold text-parchment transition-colors hover:bg-parchment/10">
                  <History className="h-4 w-4" aria-hidden="true"/> {t('My History')}
                </Link>) : null}
              <Link to="/help" className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-parchment/75 transition-colors hover:text-white">
                <HelpCircle className="h-4 w-4" aria-hidden="true"/> {t('How to use')}
              </Link>
            </div>
            <dl className="mt-8 grid max-w-xl grid-cols-3 gap-3 border-t border-parchment/15 pt-5">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-parchment/50">{t('Model')}</dt>
                <dd className="mt-1 font-display text-lg font-semibold text-white">{metadata.model_version}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-parchment/50">{t('Inputs')}</dt>
                <dd className="mt-1 font-display text-lg font-semibold text-white">{metadata.feature_order.length}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-parchment/50">{t('Crop labels')}</dt>
                <dd className="mt-1 font-display text-lg font-semibold text-white">{metadata.classes.length}</dd>
              </div>
            </dl>
          </div>

          {/* Account / session card */}
          <div className="rounded-2xl border border-parchment/15 bg-parchment/[0.07] p-5 backdrop-blur-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-clay-200">{t(user ? 'Signed in' : 'Guest access')}</p>
            {authLoading ? <p className="mt-3 text-sm text-parchment/70">{t('Checking your account…')}</p> : null}
            {!authLoading && !user ? (<>
                <p className="mt-2 text-sm leading-relaxed text-parchment/80">
                  {t('You can browse the dashboard as a guest. Log in to submit recommendations and save your history.')}
                </p>
                <ul className="mt-4 space-y-2 text-xs text-parchment/70">
                  <li className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest-200" aria-hidden="true"/>
                    {t('Model-backed recommendation with evidence gates')}
                  </li>
                  <li className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest-200" aria-hidden="true"/>
                    {t('Personal history for every saved prediction')}
                  </li>
                  <li className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest-200" aria-hidden="true"/>
                    {t('Location and fertilizer guidance in one place')}
                  </li>
                </ul>
                <p className="mt-4 text-xs text-parchment/55">
                  {t('Clicking “Get Crop Recommendation” will ask you to sign in before submitting inputs.')}
                </p>
              </>) : null}
            {!authLoading && user ? (<>
                <p className="mt-2 font-display text-2xl font-semibold text-white">{t('Welcome,')} {user.name}</p>
                <p className="mt-1 text-sm text-parchment/60">{user.email}</p>
                <div className="mt-4 rounded-xl border border-parchment/15 bg-forest-900/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-clay-200">{t('Latest recommendation')}</p>
                  {latestRecommendation ? (<div className="mt-2 space-y-1.5 text-sm text-parchment/80">
                      <p>
                        <span className="font-semibold text-white">{t('Crop:')}</span>{' '}
                        {latestRecommendation.predicted_crop ?? t('No confident recommendation')}
                      </p>
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{t('Status:')}</span>{' '}
                        <StatusPill status={latestRecommendation.decision_status} />
                      </p>
                      <p>
                        <span className="font-semibold text-white">{t('Top probability:')}</span>{' '}
                        {formatPercent(latestRecommendation.top_probability)}
                      </p>
                      <p className="text-xs text-parchment/50">
                        {new Date(latestRecommendation.created_at).toLocaleString()}
                      </p>
                    </div>) : (<p className="mt-2 text-sm text-parchment/60">{t('No recommendations saved yet.')}</p>)}
                </div>
              </>) : null}
          </div>
        </div>
      </section>

      {/* Primary prediction — the only evidence block kept on the dashboard */}
      <Surface kicker={t('Primary prediction')} title={t('Current crop evidence')} description={prediction ? `${t('Model')} ${prediction.model_version}` : t('No classification has been run for these inputs yet.')} action={prediction ? <StatusPill status={prediction.decision_status}/> : undefined}>
        {isStale && prediction && (<div className="mb-4">
            <Note kind="warn">{t('Inputs changed since this result. Rerun the classifier before using it.')}</Note>
          </div>)}

        {!prediction ? (<EmptyState title={t('Awaiting a classification')} description={t('Run the classifier on the current measurements to assemble the prediction, support and stability evidence.')} action={<Link to="/recommend" className="btn-primary">
                {t('Go to recommendation form')}
                <ArrowRight className="h-4 w-4" aria-hidden="true"/>
              </Link>}/>) : (<div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <div className="relative overflow-hidden rounded-[22px] border border-forest-900/20 bg-gradient-to-br from-forest-950 via-forest-900 to-forest-800 p-6 text-parchment">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-forest-500/25 blur-3xl"/>
              <div className="relative">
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
            </div>

            <div className="grid gap-3 content-start">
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
              <Link to="/recommend" className="btn-secondary justify-center">
                <Sprout className="h-4 w-4" aria-hidden="true"/> {t('Run another recommendation')}
              </Link>
            </div>
          </div>)}
      </Surface>

      {/* Quick tools */}
      <section className="grid gap-4 md:grid-cols-3">
        {quickLinks.map(({ to, title, description, icon: Icon, tone }) => (<Link key={to} to={to} className="group surface flex flex-col justify-between gap-4 p-5 transition-transform duration-200 hover:-translate-y-1">
            <div>
              <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true"/>
              </span>
              <h3 className="mt-4 font-display text-lg font-semibold text-forest-950">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-forest-800/65">{description}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700">
              {t('Open')} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true"/>
            </span>
          </Link>))}
      </section>
    </div>);
}
