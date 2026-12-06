import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleHelp, Languages, MapPin, Sprout } from 'lucide-react';
import { Note, Surface } from '../components/ui';
import { useI18n } from '../i18n';
const SECTIONS = [
    { key: 'help.language', icon: Languages, to: '/' },
    { key: 'help.pin', icon: MapPin, to: '/location' },
    { key: 'help.soil', icon: Sprout, to: '/classify' },
    { key: 'help.result', icon: CircleHelp, to: '/classify' },
    { key: 'help.fert', icon: BookOpen, to: '/fertilizer' },
];
export function HelpPage() {
    const { t } = useI18n();
    return (<div className="space-y-6">
      <Surface kicker={t('Plain-language guide')} title={t('help.title')} description={t('help.intro')}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {SECTIONS.map(({ key, icon: Icon, to }) => (<article key={key} className="rounded-2xl border border-forest-900/10 bg-white p-4">
              <Icon className="h-5 w-5 text-forest-700" aria-hidden="true"/>
              <h2 className="mt-2 font-display text-lg font-semibold text-forest-950">{t(key)}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-forest-800/70">{t(`${key}Body`)}</p>
              <Link className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-forest-700 underline" to={to}>
                {t('help.open')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/>
              </Link>
            </article>))}
        </div>
      </Surface>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Surface title={t('help.exampleTitle')} description={t('help.exampleIntro')}>
          <ol className="space-y-3 text-sm leading-relaxed text-forest-800/80">
            <li><strong>1. {t('help.example.step1')}</strong> — {t('help.example.detail1')}</li>
            <li><strong>2. {t('help.example.step2')}</strong> — {t('help.example.detail2')}</li>
            <li><strong>3. {t('help.example.step3')}</strong> — {t('help.example.detail3')}</li>
            <li><strong>4. {t('help.example.step4')}</strong> — {t('help.example.detail4')}</li>
          </ol>
          <div className="mt-4"><Note kind="info">{t('help.example.note')}</Note></div>
        </Surface>

        <Surface title={t('help.lowConfidence')} description={t('help.lowConfidenceIntro')}>
          <div className="space-y-3 text-sm leading-relaxed text-forest-800/80">
            <p>{t('help.lowConfidenceBody')}</p>
            <p>{t('help.lowConfidenceAction')}</p>
          </div>
          <Note kind="warn">
            {t('help.modelBoundary')}
          </Note>
          <Link to="/guidance" className="btn-secondary mt-5 inline-flex">
            {t('When to abstain')} <ArrowRight className="h-4 w-4" aria-hidden="true"/>
          </Link>
        </Surface>
      </div>

      <Surface title={t('help.sources')} description={t('help.sourcesIntro')}>
        <ul className="space-y-2 text-xs leading-relaxed text-forest-800/75">
          <li>• {t('help.source.dataset')}</li>
          <li>• {t('help.source.upag')}</li>
          <li>• {t('help.source.postal')}</li>
          <li>• {t('help.source.fertilizer')}</li>
          <li>• {t('help.source.weather')}</li>
        </ul>
      </Surface>
    </div>);
}
