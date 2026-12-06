import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudSun, FlaskConical, MapPin, Search, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import { EmptyState, ErrorState, Note, Stat, Surface } from '../components/ui';
import { SourceList } from '../components/SourceList';
import { useI18n } from '../i18n';
import { useAnalysis } from '../state/AnalysisContext';
const STAGES = ['basal', 'vegetative', 'tillering', 'flowering', 'unknown'];
export function FertilizerPage() {
    const { metadata } = useAnalysis();
    const { t, crop, fertilizer, nutrient } = useI18n();
    const [form, setForm] = useState({
        crop: '',
        state: '',
        district: '',
        growth_stage: 'basal',
        unit: '',
        N: '',
        P: '',
        K: '',
        ph: '',
        rain: '',
    });
    const [weather, setWeather] = useState(null);
    const [weatherLoading, setWeatherLoading] = useState(false);
    const [weatherError, setWeatherError] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [located, setLocated] = useState(null);
    const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
    const optional = (value) => (value.trim() === '' ? null : Number(value));
    const fetchWeather = async () => {
        setWeatherError(null);
        if (!form.district.trim() || !form.state.trim()) {
            setWeatherError(t('next_step.state_missing'));
            return;
        }
        setWeatherLoading(true);
        try {
            const search = await api.locationSearch(form.district.trim());
            const match = search.matches.find((item) => item.district === form.district.trim() || item.state === form.state.trim()) ?? search.matches[0];
            if (!match)
                throw new Error(t('location.unsupported_region'));
            setForm((current) => ({ ...current, state: match.state, district: match.district }));
            setWeather(await api.locationWeather(match.district_lgd, match.district, match.state));
        }
        catch (cause) {
            setWeather(null);
            setWeatherError(cause instanceof Error ? cause.message : t('next_step.weather_missing'));
        }
        finally {
            setWeatherLoading(false);
        }
    };
    const submit = async () => {
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            setResult(await api.fertilizerGuidance({
                crop: form.crop,
                state: form.state || null,
                district: form.district || null,
                growth_stage: form.growth_stage,
                soil: { unit: form.unit || null, N: optional(form.N), P: optional(form.P), K: optional(form.K), ph: optional(form.ph) },
                weather: {
                    temperature_c: weather?.temperature_c ?? null,
                    humidity_pct: weather?.humidity_pct ?? null,
                    forecast_max_daily_rain_mm: weather?.forecast_max_daily_rain_mm ?? optional(form.rain),
                },
            }));
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : t('Something went wrong while loading this result.'));
        }
        finally {
            setLoading(false);
        }
    };
    const manualRain = optional(form.rain);
    const rainValue = weather?.forecast_max_daily_rain_mm ?? manualRain;
    return (<div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <Surface kicker={t('Farmer tool · published guidance')} title={t('Fertilizer guidance')} description={t('fert.intro')} action={<Link className="text-xs font-semibold text-forest-700 underline" to="/help">{t('fert.helpLink')}</Link>}>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fert-crop" className="mb-1.5 block text-sm font-semibold text-forest-950">{t('fert.crop')}</label>
                <select id="fert-crop" className="field-input" value={form.crop} onChange={(event) => set('crop', event.target.value)}>
                  <option value="">{t('fert.selectCrop')}</option>
                  {(metadata?.classes ?? []).map((item) => (<option key={item} value={item}>{crop(item)}</option>))}
                </select>
              </div>
              <div>
                <label htmlFor="fert-stage" className="mb-1.5 block text-sm font-semibold text-forest-950">{t('fert.stage')}</label>
                <select id="fert-stage" className="field-input" value={form.growth_stage} onChange={(event) => set('growth_stage', event.target.value)}>
                  {STAGES.map((item) => <option key={item} value={item}>{t(`fert.stage.${item}`)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="fert-state" className="mb-1.5 block text-sm font-semibold text-forest-950">{t('fert.state')}</label>
                <input id="fert-state" className="field-input" value={form.state} onChange={(event) => set('state', event.target.value)}/>
              </div>
              <div>
                <label htmlFor="fert-district" className="mb-1.5 block text-sm font-semibold text-forest-950">{t('fert.district')}</label>
                <input id="fert-district" className="field-input" value={form.district} onChange={(event) => set('district', event.target.value)}/>
              </div>
            </div>

            <div className="rounded-2xl border border-forest-900/10 bg-forest-50/60 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <MapPin className="h-4 w-4 text-forest-600" aria-hidden="true"/>
                <p className="text-xs font-semibold text-forest-950">{t('fert.locate')}</p>
                <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" onClick={async () => {
            const query = form.district || form.state;
            if (!query.trim())
                return;
            try {
                const found = await api.locationSearch(query.trim());
                const match = found.matches[0];
                if (match) {
                    setForm((current) => ({ ...current, district: match.district, state: match.state }));
                    setLocated(`${match.district}, ${match.state}`);
                }
                else {
                    setLocated(t(found.message_code ?? 'location.unsupported_region'));
                }
            }
            catch (cause) {
                setLocated(cause instanceof Error ? cause.message : t('location.unsupported_region'));
            }
        }}>
                  <Search className="h-3.5 w-3.5" aria-hidden="true"/> {t('loc.search')}
                </button>
              </div>
              {located && <p className="mt-2 text-[11px] text-forest-800/65">{located}</p>}
            </div>

            <div className="rounded-2xl border border-forest-900/10 bg-white p-3.5">
              <p className="mb-2 text-sm font-semibold text-forest-950">{t('fert.soilHeading')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="soil-unit" className="mb-1.5 block text-xs font-semibold text-forest-800">{t('fert.soilUnit')}</label>
                  <select id="soil-unit" className="field-input" value={form.unit} onChange={(event) => set('unit', event.target.value)}>
                    <option value="">{t('fert.soilUnitUnknown')}</option>
                    <option value="kg/ha">kg/ha</option>
                  </select>
                  <p className="mt-1 text-[11px] text-forest-800/60">{t('fert.soilUnitHint')}</p>
                </div>
                {['N', 'P', 'K'].map((key) => (<div key={key}>
                    <label htmlFor={`soil-${key}`} className="mb-1.5 block text-xs font-semibold text-forest-800">
                      {nutrient(key)} ({key}) · kg/ha
                    </label>
                    <input id={`soil-${key}`} className="field-input" type="number" min="0" step="0.1" value={form[key]} onChange={(event) => set(key, event.target.value)}/>
                  </div>))}
                <div>
                  <label htmlFor="soil-ph" className="mb-1.5 block text-xs font-semibold text-forest-800">{t('fert.ph')}</label>
                  <input id="soil-ph" className="field-input" type="number" min="0" max="14" step="0.1" value={form.ph} onChange={(event) => set('ph', event.target.value)}/>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-forest-900/10 bg-white p-3.5">
              <p className="mb-2 text-sm font-semibold text-forest-950">{t('fert.weatherHeading')}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" onClick={() => void fetchWeather()} disabled={weatherLoading}>
                  <CloudSun className="h-3.5 w-3.5" aria-hidden="true"/>
                  {weatherLoading ? t('fert.weatherLoading') : t('fert.useLocationWeather')}
                </button>
              </div>
              <div className="mt-3">
                <label htmlFor="manual-rain" className="mb-1.5 block text-xs font-semibold text-forest-800">
                  {t('fert.rain')} · mm
                </label>
                <input id="manual-rain" className="field-input" type="number" min="0" step="0.1" value={form.rain} onChange={(event) => set('rain', event.target.value)} disabled={Boolean(weather)}/>
                <p className="mt-1 text-[11px] text-forest-800/60">{t('fert.manualWeatherHint')}</p>
              </div>
              {weather && (<div className="mt-3 rounded-xl bg-forest-50 p-3 text-[11px] leading-relaxed text-forest-800/75">
                  <p className="font-semibold">{weather.location.name}, {weather.location.admin1}</p>
                  <p>{t('fert.weatherDate')}: {weather.observed_at}</p>
                  <p>{t('fert.rain')}: {weather.forecast_max_daily_rain_mm ?? '—'} mm · Open-Meteo · CC BY 4.0</p>
                </div>)}
              {weatherError && <Note kind="warn">{weatherError}</Note>}
            </div>

            <button type="button" className="btn-primary w-full" onClick={() => void submit()} disabled={loading}>
              <FlaskConical className="h-4 w-4" aria-hidden="true"/>
              {loading ? t('fert.loading') : t('fert.getGuidance')}
            </button>
            {error && <ErrorState message={error}/>}
          </div>
        </Surface>

        <div className="space-y-6">
          {!result && (<Surface title={t('fert.guidanceHeading')} description={t('fert.resultPlaceholder')}>
              <EmptyState title={t('fert.noResult')} description={t('fert.noResultBody')}/>
            </Surface>)}
          {result && (<>
              <Surface title={t('fert.guidanceHeading')} description={`${crop(result.crop_key ?? '')} · ${result.region ?? ''}`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  {result.nutrient_notes.map((item) => (<Stat key={item.nutrient} label={`${nutrient(item.nutrient)} (${item.nutrient})`} value={t(item.code)} hint={`${item.value} ${item.unit} · ${t(item.rating_code)} · ${t(item.source_id)}`}/>))}
                </div>
                {result.ph_note && (<div className="mt-4"><Note kind="warn">{t(result.ph_note.code, result.ph_note.params)}</Note></div>)}
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {result.rate ? (<div className="rounded-2xl border border-forest-600/20 bg-forest-50 p-4">
                      <p className="eyebrow">{t('fert.rate')} · kg/ha</p>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                        {Object.entries(result.rate.dose_kg_ha).map(([key, value]) => (<span key={key} className="text-sm font-semibold text-forest-950">{key}: {value}</span>))}
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-forest-800/65">{t(result.rate.note_code)}</p>
                      <p className="mt-3 text-xs font-semibold text-forest-950">{t('fert.products')}</p>
                      <ul className="mt-1 space-y-1 text-[11px] text-forest-800/70">
                        {result.rate.products.map((item) => (<li key={item.key}>
                            {fertilizer(item.key)} — {nutrient(item.nutrient)} {item.content_pct}%
                          </li>))}
                      </ul>
                    </div>) : (<div className="rounded-2xl border border-clay-500/30 bg-clay-100/60 p-4">
                      <p className="eyebrow">{t('fert.rate')}</p>
                      <p className="mt-2 text-sm text-clay-700">{t('fert.noRate')}</p>
                    </div>)}
                  <div className="rounded-2xl border border-forest-900/10 bg-white p-4">
                    <p className="eyebrow">{t('fert.timing')}</p>
                    {result.timing.length > 0 ? (<ul className="mt-2 space-y-2 text-xs leading-relaxed text-forest-800/75">
                        {result.timing.map((item, index) => (<li key={index}>• {t(item.text_code, item.params)}</li>))}
                      </ul>) : (<p className="mt-2 text-xs text-forest-800/65">{t('fert.noTiming')}</p>)}
                  </div>
                </div>
                {result.weather_timing && (<div className="mt-4"><Note kind="info">
                    <strong className="block font-semibold">{t('fert.weatherTiming')}</strong>
                    {t(result.weather_timing.code, result.weather_timing.params)}
                  </Note></div>)}
                {rainValue !== null && !result.weather_timing && (<p className="mt-3 text-[11px] text-forest-800/60">{t('fert.rain')}: {rainValue} mm</p>)}
              </Surface>

              {result.next_steps.length > 0 && (<Surface title={t('fert.nextSteps')} description={t('fert.nextStepsBody')}>
                  <ul className="space-y-2">
                    {result.next_steps.map((step, index) => (<li key={`${step.code}-${index}`} className="flex gap-2 text-xs leading-relaxed text-forest-800/75">
                        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-clay-100 text-[10px] font-bold text-clay-700">{index + 1}</span>
                        {t(step.code, step.params)}
                      </li>))}
                  </ul>
                </Surface>)}

              <Surface title={t('fert.sources')} description={t('fert.sourcesBody')}>
                <SourceList sources={result.sources} ids={result.rate?.source_ids ?? Object.keys(result.sources)}/>
                <div className="mt-4"><Note kind="warn"><ShieldCheck className="mb-1 h-4 w-4" aria-hidden="true"/>{t(result.disclaimer_code)}</Note></div>
              </Surface>
            </>)}
        </div>
      </div>
    </div>);
}
