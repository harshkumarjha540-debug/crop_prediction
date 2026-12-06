import { ArrowLeft, ArrowRight, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { EmptyState, Note, Surface } from '../components/ui';
import { cropDetail } from '../data/cropDetails';
import { localizedCropDetail } from '../data/cropText';
import { useI18n } from '../i18n';
import { cropDetailsPath } from '../lib/cropKey';
const CONDITION_ROWS = [
    { label: 'Temperature', key: 'temperature' },
    { label: 'Rainfall and irrigation', key: 'water' },
    { label: 'Sunlight', key: 'sunlight' },
    { label: 'Soil type', key: 'soil' },
    { label: 'Drainage', key: 'drainage' },
    { label: 'Soil pH', key: 'ph' },
];
const NPK_ROLES = [
    {
        symbol: 'N',
        label: 'Nitrogen',
        role: 'Builds leaves and stems. Too little gives pale, weak growth; too much can delay flowers and fruit.',
    },
    {
        symbol: 'P',
        label: 'Phosphorus',
        role: 'Supports roots, flowering and the plant’s energy transfer.',
    },
    {
        symbol: 'K',
        label: 'Potassium',
        role: 'Helps water balance, strong stems, disease tolerance and fruit or grain quality.',
    },
];
function Section({ title, children }) {
    return (<section className="surface-muted p-4 md:p-5">
      <h2 className="font-display text-lg font-semibold text-forest-950">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-forest-800/80">{children}</div>
    </section>);
}
export function CropDetailsPage() {
    const { cropSlug = '' } = useParams();
    const location = useLocation();
    const { t, crop, locale } = useI18n();
    const detail = localizedCropDetail(cropDetail(cropSlug), locale);
    const returnState = location.state;
    const backTo = returnState?.from === '/' || returnState?.from === '/classify' ? returnState.from : '/classify';
    if (!detail) {
        return (<Surface kicker={t('Crop details')} title={t('Crop not found')}>
        <EmptyState title={t('No details for this crop yet')} description={t('The link may be out of date, or this crop is not one of the classifier’s saved classes.')} action={<Link className="btn-primary" to={backTo}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true"/> {t('Back to Prediction')}
            </Link>}/>
      </Surface>);
    }
    const displayName = crop(detail.key);
    const photo = detail.photo;
    return (<div className="space-y-6">
      <Surface kicker={t('Crop details')} title={displayName} description={<>
            {displayName} ·{' '}
            {t('General growing background, not a prediction or a field prescription for your farm.')}
          </>} action={<Link className="btn-secondary shrink-0" to={backTo}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true"/> {t('Back to Prediction')}
          </Link>}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <figure className="overflow-hidden rounded-[18px] border border-forest-900/10 bg-[#faf7ee]">
            {photo?.url ? (<img src={photo.url} alt={photo.alt} className="h-56 w-full object-cover md:h-80" loading="lazy"/>) : (<div className="grid h-56 place-items-center text-forest-800/60 md:h-80">
                <ImageIcon className="h-10 w-10" aria-hidden="true"/>
                <span className="sr-only">{t('No photo available')}</span>
              </div>)}
            <figcaption className="border-t border-forest-900/10 px-4 py-3 text-[11px] leading-relaxed text-forest-800/65">
              <span className="font-semibold text-forest-900">{t('Photo')}:</span> {photo?.caption || t('No photo available')}
              {photo?.creditUrl && (<>
                  {' · '}
                  <a className="underline" href={photo.creditUrl} target="_blank" rel="noreferrer">
                    {t('Image credit')}: {photo.credit || 'Wikimedia Commons'}
                  </a>
                </>)}
              {photo?.license && (<>
                  {' · '}
                  {photo.licenseUrl ? (<a className="underline" href={photo.licenseUrl} target="_blank" rel="noreferrer">
                      {photo.license}
                    </a>) : (photo.license)}
                </>)}
            </figcaption>
          </figure>

          <div className="space-y-4">
            <Section title={t('Origin')}>
              <p>{detail.origin}</p>
            </Section>

            <Section title={t('Growing conditions')}>
              <div className="grid gap-4 sm:grid-cols-2">
                {CONDITION_ROWS.map(({ label, key }) => (<div key={key}>
                    <p className="eyebrow">{t(label)}</p>
                    <p className="mt-1">{detail.conditions[key]}</p>
                  </div>))}
              </div>
              <Note kind="info">
                {t('These are typical ranges. Confirm the variety and local calendar with a nearby extension office or experienced grower.')}
              </Note>
            </Section>
          </div>
        </div>
      </Surface>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title={t('Nutrient requirements')}>
          <p>{detail.nutrients.summary}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {NPK_ROLES.map(({ symbol, label, role }) => (<div key={symbol} className="rounded-xl border border-forest-900/10 bg-white p-3">
                <p className="font-semibold text-forest-950">
                  {t(label)} ({symbol})
                </p>
                <p className="mt-1 text-xs leading-relaxed text-forest-800/70">{t(role)}</p>
              </div>))}
          </div>
          <Note kind="warn">
            <strong>{t('Region and soil notes')}: </strong>
            {detail.nutrients.regionNote}
          </Note>
          <Link className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700 underline" to="/fertilizer">
            {t('Open fertilizer guidance for your soil test')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/>
          </Link>
        </Section>

        <Section title={t('Planting and harvesting')}>
          <div className="space-y-3">
            {[
            { label: 'Typical planting season', value: detail.planting.season },
            { label: 'Time to maturity', value: detail.planting.maturity },
            { label: 'Signs the crop is ready', value: detail.planting.harvestSigns },
        ].map(({ label, value }) => (<div key={label}>
                <p className="eyebrow">{t(label)}</p>
                <p className="mt-1">{value}</p>
              </div>))}
          </div>
          <Note kind="warn">
            <strong>{t('Region-specific advice')}: </strong>
            {detail.planting.regionNote}
          </Note>
        </Section>
      </div>

      <Section title={t('Uses and nutritional value')}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="eyebrow">{t('Common uses')}</p>
            <p className="mt-1">{detail.uses.uses}</p>
          </div>
          <div>
            <p className="eyebrow">{t('Main dietary nutrients')}</p>
            <p className="mt-1">{detail.uses.nutrition}</p>
          </div>
        </div>
      </Section>

      <Surface kicker={t('Source links')} title={t('Reliable references')}>
        <ul className="grid gap-3 md:grid-cols-2">
          {detail.references.map((reference) => (<li key={`${reference.publisher}-${reference.url}`} className="rounded-xl border border-forest-900/10 bg-white p-3.5">
              <a className="inline-flex items-start gap-1.5 font-semibold text-forest-800 underline" href={reference.url} target="_blank" rel="noreferrer">
                <span>{t(reference.label)}</span>
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true"/>
              </a>
              <p className="mt-1 text-xs leading-relaxed text-forest-800/65">
                {reference.publisher} · {t(reference.usedFor)}
              </p>
            </li>))}
        </ul>
        <div className="mt-4">
          <Link className="btn-secondary" to={backTo}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true"/> {t('Back to Prediction')}
          </Link>
        </div>
      </Surface>

      <p className="text-xs leading-relaxed text-forest-800/60">
        {t('Crop detail links use the exact class names from the saved model.')}{' '}
        {detail.key !== cropSlug && (<>
            {t('This page was reached through the alias')} <code>{cropSlug}</code>{' '}
            {t('for')} <Link className="underline" to={cropDetailsPath(detail.key)}>{displayName}</Link>.
          </>)}
      </p>
    </div>);
}
