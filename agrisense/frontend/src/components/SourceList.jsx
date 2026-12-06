import { ExternalLink } from 'lucide-react';
import { useI18n } from '../i18n';
export function SourceList({ sources, ids }) {
    const { t } = useI18n();
    const entries = (ids ?? Object.keys(sources))
        .map((id) => ({ id, source: sources[id] }))
        .filter((entry) => Boolean(entry.source));
    if (entries.length === 0)
        return null;
    return (<ul className="space-y-2">
      {entries.map(({ id, source }) => (<li key={id} className="rounded-xl border border-forest-900/10 bg-white px-3 py-2.5">
          <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-forest-800 hover:text-forest-950">
            {source.title}
            <ExternalLink className="h-3 w-3" aria-hidden="true"/>
          </a>
          <p className="mt-0.5 text-[11px] text-forest-800/65">{source.publisher}</p>
          {source.license && <p className="mt-0.5 text-[11px] text-forest-800/55">{t(source.license)}</p>}
          {source.used_for && <p className="mt-1 text-[11px] leading-relaxed text-forest-800/60">{t(source.used_for)}</p>}
          {source.note && <p className="mt-1 text-[11px] leading-relaxed text-forest-800/60">{t(source.note)}</p>}
        </li>))}
    </ul>);
}
