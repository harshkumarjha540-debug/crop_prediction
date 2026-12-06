import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CircleCheck, MapPin, Search } from 'lucide-react';
import { api } from '../api';
import { EmptyState, ErrorState, Loading, Note, Surface } from '../components/ui';
import { SourceList } from '../components/SourceList';
import { useI18n } from '../i18n';
const SEASONS = ['Kharif', 'Rabi', 'Summer'];
export function LocationPage() {
    const { t, crop } = useI18n();
    const [query, setQuery] = useState('');
    const [season, setSeason] = useState('Kharif');
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState(null);
    const [result, setResult] = useState(null);
    const [selected, setSelected] = useState(null);
    const [crops, setCrops] = useState(null);
    const [loadingCrops, setLoadingCrops] = useState(false);
    const [cropError, setCropError] = useState(null);
    const loadCrops = async (match, chosenSeason) => {
        setSelected(match);
        setCropError(null);
        setCrops(null);
        if (!match.crop_data_available) {
            setCropError(t('location.no_crop_data'));
            return;
        }
        setLoadingCrops(true);
        try {
            setCrops(await api.locationCrops(match.district_lgd, chosenSeason));
        }
        catch (error) {
            setCropError(error instanceof Error ? error.message : t('Something went wrong while loading this result.'));
        }
        finally {
            setLoadingCrops(false);
        }
    };
    const search = async () => {
        if (!query.trim())
            return;
        setSearching(true);
        setSearchError(null);
        setResult(null);
        setSelected(null);
        setCrops(null);
        try {
            const next = await api.locationSearch(query.trim());
            setResult(next);
            if (next.status === 'matched' && next.matches[0])
                await loadCrops(next.matches[0], season);
        }
        catch (error) {
            setSearchError(error instanceof Error ? error.message : t('Something went wrong while loading this result.'));
        }
        finally {
            setSearching(false);
        }
    };
    return (<div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Surface kicker={t('Farmer tool · area-based')} title={t('Find crops by area')} description={t('loc.intro')} action={<Link className="text-xs font-semibold text-forest-700 underline" to="/help">{t('loc.helpLink')}</Link>}>
          <div className="space-y-4">
            <div>
              <label htmlFor="location-query" className="mb-1.5 block text-sm font-semibold text-forest-950">
                {t('loc.inputLabel')}
              </label>
              <div className="flex gap-2">
                <input id="location-query" className="field-input" placeholder={t('loc.inputPlaceholder')} value={query} maxLength={80} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter')
                void search();
        }}/>
                <button type="button" className="btn-primary px-3" onClick={() => void search()} disabled={searching}>
                  <Search className="h-4 w-4" aria-hidden="true"/>
                  <span className="sr-only sm:not-sr-only">{searching ? t('loc.searching') : t('loc.search')}</span>
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="season" className="mb-1.5 block text-sm font-semibold text-forest-950">
                {t('loc.season')}
              </label>
              <select id="season" className="field-input" value={season} onChange={(event) => setSeason(event.target.value)}>
                {SEASONS.map((item) => (<option key={item} value={item}>{t(item)}</option>))}
              </select>
              <p className="mt-1 text-[11px] text-forest-800/60">{t('loc.seasonHint')}</p>
            </div>
            {searchError && <ErrorState message={searchError}/>}
          </div>
        </Surface>

        <Surface title={t('loc.matched')} description={t('loc.needsConfirmation')}>
          {searching && <Loading label={t('Loading real results…')}/>}
          {!searching && !result && (<EmptyState title={t('loc.noResults')} description={t('loc.inputLabel')}/>)}
          {result && result.message_code && (<Note kind="warn">
              {t(result.message_code, result.matches[0]?.matched_text ? { query: result.matches[0].matched_text } : undefined)}
            </Note>)}
          {result && result.matches.length > 0 && (<div className="space-y-2">
              {result.matches.map((match) => {
                const active = selected?.district_lgd === match.district_lgd;
                return (<button key={`${match.district_lgd}-${match.state}`} type="button" onClick={() => void loadCrops(match, season)} className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${active ? 'border-forest-600 bg-forest-50' : 'border-forest-900/10 bg-white hover:bg-forest-50'}`}>
                    <MapPin className="h-4 w-4 shrink-0 text-forest-600" aria-hidden="true"/>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-forest-950">
                        {match.district}, {match.state}
                      </span>
                      <span className="block text-[11px] text-forest-800/60">
                        LGD {match.district_lgd} · {match.pincodes.slice(0, 3).join(', ')}
                      </span>
                    </span>
                    {active && <CircleCheck className="h-4 w-4 text-forest-700" aria-hidden="true"/>}
                  </button>);
            })}
            </div>)}
        </Surface>
      </div>

      {loadingCrops && <Loading label={t('Loading real results…')}/>}
      {cropError && <ErrorState message={cropError}/>}
      {crops && (<Surface kicker={t('Published crop-area statistics')} title={t('loc.commonlyGrownTitle')} description={`${t('loc.cropsFor')} ${crops.district?.district ?? ''}, ${crops.district?.state ?? ''} · ${crops.season ? t(crops.season) : ''}`} action={<span className="pill bg-forest-100 text-forest-800">{t('location.commonly_grown')}</span>}>
          {crops.crops.length === 0 ? (<EmptyState title={t('loc.noResults')} description={t('location.no_season_data')}/>) : (<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {crops.crops.map((item) => (<article key={item.crop_key} className="rounded-2xl border border-forest-900/10 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold capitalize text-forest-950">{crop(item.crop_name)}</h3>
                    <span className="pill bg-forest-100 text-forest-800">{t('location.commonly_grown')}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-forest-800/70">
                    {t(item.reason_code, item.params)}
                  </p>
                  <p className="mt-2 text-[11px] text-forest-800/60">
                    {t('loc.areaBasis')}: {item.area_ha_per_year.toLocaleString()} {t('loc.areaUnit')} · {t('loc.share')} {item.share_pct}%
                  </p>
                </article>))}
            </div>)}
          <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <Note kind="warn">
              <strong className="block font-semibold">{t('loc.notPredictionTitle')}</strong>
              {t(crops.note_code ?? 'location.not_model_prediction')}
            </Note>
            <div>
              <p className="mb-2 text-xs font-semibold text-forest-950">{t('loc.sourceHeading')}</p>
              <SourceList sources={crops.sources} ids={['upag_apy', 'postal']}/>
            </div>
          </div>
          <Link to="/classify" className="btn-secondary mt-5 inline-flex">
            {t('loc.useMeasurements')} <ArrowRight className="h-4 w-4" aria-hidden="true"/>
          </Link>
        </Surface>)}
    </div>);
}
