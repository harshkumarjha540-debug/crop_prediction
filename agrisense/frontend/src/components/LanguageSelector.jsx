import { Languages } from 'lucide-react';
import { useI18n } from '../i18n';
export function LanguageSelector({ compact = false }) {
    const { locale, setLocale, t, locales } = useI18n();
    return (<label className={`flex items-center gap-1.5 rounded-xl border border-forest-900/12 bg-white/80 text-forest-800 ${compact ? 'px-2 py-1.5' : 'px-2.5 py-2'}`}>
      <Languages className="h-4 w-4 shrink-0 text-forest-600" aria-hidden="true"/>
      <span className="sr-only">{t('Language')}</span>
      <select aria-label={t('Language')} value={locale} onChange={(event) => setLocale(event.target.value)} className="max-w-[92px] cursor-pointer bg-transparent text-xs font-semibold outline-none sm:max-w-none">
        {locales.map((item) => (<option key={item.code} value={item.code}>
            {item.native}
          </option>))}
      </select>
    </label>);
}
