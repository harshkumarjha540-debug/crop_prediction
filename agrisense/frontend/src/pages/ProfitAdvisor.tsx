import { useEffect, useState } from 'react';
import { MapPin, TrendingUp } from 'lucide-react';
import { api } from '../api';
import { FeatureForm } from '../components/FeatureForm';
import { FertilizerGuidePanel } from '../components/FertilizerGuidePanel';
import { GuidedExamplePicker } from '../components/GuidedExamplePicker';
import {
  Card,
  ErrorState,
  Loading,
  Note,
  Stat,
  StatusPill,
  formatNumber,
  formatPercent,
} from '../components/ui';
import { useAsync } from '../hooks';
import { coerceFeatureValues, validateFeatureValues } from '../lib/validation';
import type { DemoExample, FeatureValues, ProfitAdvisorResponse } from '../types';

const INPUT_KEY = 'agrisense.profit-inputs';
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const formatInr = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : rupees.format(value);

function detailOf(error: unknown): string {
  if (error && typeof error === 'object' && 'detail' in error) {
    return String((error as { detail: unknown }).detail);
  }
  return error instanceof Error ? error.message : 'The advisor request failed.';
}

function statusOf(error: unknown): number {
  if (error && typeof error === 'object' && 'status' in error) {
    return Number((error as { status: unknown }).status);
  }
  return 0;
}

export function ProfitAdvisorPage() {
  const meta = useAsync(api.metadata);
  const market = useAsync(api.marketSupport);
  const [values, setValues] = useState<FeatureValues | null>(null);
  const [pincode, setPincode] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [yieldPerAcre, setYieldPerAcre] = useState('20');
  const [costPerAcre, setCostPerAcre] = useState('25000');
  const [result, setResult] = useState<ProfitAdvisorResponse | null>(null);
  const [error, setError] = useState<{ status: number; detail: string } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem(INPUT_KEY);
    if (raw) {
      try {
        const saved = coerceFeatureValues(JSON.parse(raw) as Record<string, unknown>);
        if (saved) {
          setValues(saved);
          return;
        }
      } catch {
        sessionStorage.removeItem(INPUT_KEY);
      }
    }
    if (meta.data?.example_input) setValues({ ...meta.data.example_input });
  }, [meta.data]);

  const applyExample = (example: DemoExample) => {
    setValues({ ...example.features });
    setValidationError(null);
    setResult(null);
    setError(null);
  };

  const lookup = async () => {
    setLookingUp(true);
    setLookupError(null);
    try {
      const location = await api.location(pincode);
      setPincode(location.pincode);
      setState(location.state);
      setDistrict(location.district);
    } catch (err) {
      setLookupError(detailOf(err));
    } finally {
      setLookingUp(false);
    }
  };

  const submit = async () => {
    const problem = validateFeatureValues(values);
    const cropYield = Number(yieldPerAcre);
    const cropCost = Number(costPerAcre);
    const invalid =
      !state.trim() ||
      !Number.isFinite(cropYield) ||
      cropYield <= 0 ||
      !Number.isFinite(cropCost) ||
      cropCost < 0;
    const message = problem
      ? problem
      : invalid
        ? 'Enter a state, a positive expected yield and a non-negative expected cost.'
        : null;
    setValidationError(message);
    if (message || !values || invalid) return;

    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const response = await api.profitAdvisor({
        features: values,
        state: state.trim(),
        district: district.trim() || null,
        pincode: /^\d{6}$/.test(pincode) ? pincode : null,
        yield_qtl_per_acre: cropYield,
        cost_per_acre: cropCost,
      });
      setResult(response);
    } catch (err) {
      setError({ status: statusOf(err), detail: detailOf(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (meta.loading || market.loading) {
    return <Loading label="Loading measurements and live market coverage…" />;
  }
  if (meta.error) {
    return (
      <ErrorState
        message={meta.error.detail}
        modelMissing={meta.error.status === 503}
        onRetry={() => void meta.reload()}
      />
    );
  }
  if (market.error) {
    return <ErrorState message={market.error.detail} onRetry={() => void market.reload()} />;
  }
  if (!meta.data || !values) return <Loading label="Preparing the advisor form…" />;

  const supportedStates = market.data?.supported_states ?? [];
  const top = result?.recommended ?? result?.candidates[0] ?? null;
  const price = top?.market_price;

  return (
    <div className="space-y-6">
      <Note>
        This advisor combines three separate inputs: your measurements, a <strong>live mandi modal
        price</strong>, and <strong>yield and cost values you enter yourself</strong>. It does not
        invent field-trial yields, input prices, fertilizer doses or application schedules.
      </Note>

      <Card
        title="1. Farmer location and market"
        subtitle="Enter a pincode to fill state and district, or edit them manually."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Pincode</span>
            <div className="flex gap-2">
              <input
                className="input"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(event) => setPincode(event.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 411001"
                aria-label="Farmer pincode"
              />
              <button
                type="button"
                className="btn-ghost shrink-0"
                onClick={() => void lookup()}
                disabled={lookingUp || pincode.length !== 6}
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {lookingUp ? 'Finding…' : 'Find'}
              </button>
            </div>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">State</span>
            <input
              className="input"
              list="supported-mandi-states"
              value={state}
              onChange={(event) => setState(event.target.value)}
              placeholder="Maharashtra"
              aria-label="Mandi state"
            />
            <datalist id="supported-mandi-states">
              {supportedStates.map((name) => <option key={name} value={name} />)}
            </datalist>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">District (optional)</span>
            <input
              className="input"
              value={district}
              onChange={(event) => setDistrict(event.target.value)}
              placeholder="Pune"
              aria-label="Mandi district"
            />
          </label>
        </div>
        {lookupError && <p className="mt-3 text-sm text-red-700" role="alert">{lookupError}</p>}
        <p className="mt-3 text-xs text-forest-800/60">
          Live prices currently cover {supportedStates.join(', ') || 'a limited set of states'}.
          Postal district is only an approximation of the farming location.
        </p>
      </Card>

      <Card
        title="2. Soil and weather measurements"
        subtitle="The same seven dataset measurements used by the crop classifier."
        action={
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={submitting}>
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Comparing…' : 'Recommend by profit'}
          </button>
        }
      >
        <div className="mb-5 border-b border-forest-900/10 pb-5">
          <GuidedExamplePicker onSelect={applyExample} disabled={submitting} />
        </div>
        <FeatureForm
          values={values}
          onChange={(next) => { setValues(next); setValidationError(null); }}
          metadata={meta.data}
          onReset={() => setValues({ ...(meta.data!.example_input ?? values) })}
          onExample={() => setValues({ ...(meta.data!.example_input ?? values) })}
          disabled={submitting}
        />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Expected yield (quintals/acre)</span>
            <input
              className="input"
              type="number"
              min="0.1"
              step="0.1"
              value={yieldPerAcre}
              onChange={(event) => setYieldPerAcre(event.target.value)}
              aria-label="Expected yield in quintals per acre"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-forest-800">Expected cost (INR/acre)</span>
            <input
              className="input"
              type="number"
              min="0"
              step="100"
              value={costPerAcre}
              onChange={(event) => setCostPerAcre(event.target.value)}
              aria-label="Expected cost in INR per acre"
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-forest-800/60">
          Use your own local estimates. They are used only for this comparison and are not saved
          by the application.
        </p>
        {validationError && <p className="mt-3 text-sm font-medium text-red-700" role="alert">{validationError}</p>}
        {error && (
          <div className="mt-4">
            <ErrorState message={error.detail} modelMissing={error.status === 503} />
          </div>
        )}
      </Card>

      {!result && !submitting && (
        <Card title="No comparison yet">
          <p className="text-sm text-forest-800/70">
            Add a location and your own yield/cost estimates, then run the advisor to see a
            price-backed shortlist and the dataset-based nutrient focus for its leading crop.
          </p>
        </Card>
      )}

      {result && (
        <>
          <Card
            title="Profit-backed crop shortlist"
            subtitle="Ranked by model-weighted gross margin across the eight model-preferred crops with a live price."
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-forest-800/60">
                  {result.recommended ? 'Indicative leading crop' : 'Exploratory shortlist'}
                </p>
                <h2 className="mt-2 font-display text-3xl font-semibold text-forest-950">
                  {result.recommended
                    ? result.recommended.crop.replace(/_/g, ' ')
                    : top
                      ? `${top.crop.replace(/_/g, ' ')} (not recommended)`
                      : 'No priced crop found'}
                </h2>
                <p className="mt-1 text-sm text-forest-800/70">{result.explanation}</p>
              </div>
              <StatusPill status={result.model_status} />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <Stat
                label="Gross margin / acre"
                value={formatInr(top?.gross_margin_inr)}
                hint={`${formatNumber(top?.yield_qtl_per_acre, 1)} qtl/acre entered × live price − ${formatInr(top?.cost_per_acre)} entered cost`}
                accent
              />
              <Stat
                label="Model-weighted margin"
                value={formatInr(top?.model_weighted_margin_inr)}
                hint="Gross margin × classifier probability (preference weight only)"
              />
              <Stat
                label="Live modal price"
                value={formatInr(price?.modal_price_inr_per_quintal)}
                hint={`${price?.market_count ?? 0} markets · ${price?.price_date ?? 'date unavailable'} · ${result.price_source.unit}`}
              />
            </div>

            <div className="mt-4 space-y-3">
              <Note>
                {market.data?.note ??
                  'Live modal price and quoting-market count are a market signal, not measured crop demand or a farm-gate price.'}
              </Note>
              {result.price_source.stale_notice && (
                <Note kind="warn">{result.price_source.stale_notice}</Note>
              )}
              {result.price_source.district_requested &&
                result.candidates.some((row) => row.note?.includes('state-level')) && (
                  <Note kind="warn">
                    No district-specific quote was found for every crop; state-level markets were used.
                  </Note>
                )}
              <Note kind="warn">{result.disclaimer}</Note>
            </div>
          </Card>

          <Card title="Ranked candidates" subtitle="Gross margin uses your yield and cost; the model only supplies a preference weight.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-forest-900/10 text-xs uppercase tracking-wide text-forest-800/60">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Crop</th>
                    <th className="py-2 pr-3">Model probability</th>
                    <th className="py-2 pr-3">Live price</th>
                    <th className="py-2 pr-3">Gross margin</th>
                    <th className="py-2 pr-3">Weighted margin</th>
                    <th className="py-2">Nutrient focus</th>
                  </tr>
                </thead>
                <tbody>
                  {result.candidates.map((row) => (
                    <tr key={row.crop} className="border-b border-forest-900/5 align-top">
                      <td className="py-2 pr-3 font-mono text-forest-800">{row.rank}</td>
                      <td className="py-2 pr-3 font-semibold capitalize text-forest-900">
                        {row.crop.replace(/_/g, ' ')}
                        {row.note && <span className="mt-1 block text-[11px] font-normal text-amber-700">{row.note}</span>}
                      </td>
                      <td className="py-2 pr-3 font-mono text-forest-800">{formatPercent(row.model_probability)}</td>
                      <td className="py-2 pr-3 font-mono text-forest-800">
                        {formatInr(row.market_price?.modal_price_inr_per_quintal)}
                      </td>
                      <td className="py-2 pr-3 font-mono text-forest-800">{formatInr(row.gross_margin_inr)}</td>
                      <td className="py-2 pr-3 font-mono text-forest-800">{formatInr(row.model_weighted_margin_inr)}</td>
                      <td className="py-2 text-xs capitalize text-forest-800/70">
                        {row.fertilizer_emphasis.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <Note kind="warn">
                A model probability is not a measured chance of survival, yield or profit. Empty
                price cells mean no live quote was found for that crop in the selected market.
              </Note>
            </div>
          </Card>

          {result.fertilizer_guide && (
            <>
              <FertilizerGuidePanel guide={result.fertilizer_guide} />
              <Note>
                This nutrient focus is conditional on the crop named above. If the model status is
                “Abstaining” or “Use caution”, treat it as discussion material for an agronomist,
                not a recommendation to plant or apply fertilizer.
              </Note>
            </>
          )}

          <Card title="Data provenance" subtitle="Where each part of this comparison came from.">
            <div className="grid gap-3 text-xs text-forest-800/70 sm:grid-cols-2">
              <p><strong className="text-forest-900">Location:</strong> {result.location.source} · {result.location.state}{result.location.district ? ` / ${result.location.district}` : ''}</p>
              <p><strong className="text-forest-900">Prices:</strong> {result.price_source.name}</p>
              <p><strong className="text-forest-900">Dataset:</strong> {String(result.fertilizer_guide?.dataset_source?.name ?? 'Crop Recommendation Dataset')}</p>
              <p><strong className="text-forest-900">Fetched:</strong> {result.price_source.latest_fetched_at ?? 'not reported'}</p>
            </div>
            {result.price_source.unpriced_crops.length > 0 && (
              <p className="mt-3 text-xs text-amber-700">
                No live quote found for: {result.price_source.unpriced_crops.join(', ')}.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
