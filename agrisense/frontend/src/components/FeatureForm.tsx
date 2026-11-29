import { RotateCcw, WandSparkles } from 'lucide-react';
import type { FeatureKey, FeatureValues, Metadata } from '../types';

const FEATURES: FeatureKey[] = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'];

const STEPS: Record<FeatureKey, number> = {
  N: 1,
  P: 1,
  K: 1,
  temperature: 0.1,
  humidity: 0.1,
  ph: 0.01,
  rainfall: 0.1,
};

function sliderBounds(feature: FeatureKey, metadata: Metadata | null): [number, number] {
  const range = metadata?.dataset.profile.feature_ranges[feature];
  const physical = metadata?.physical_bounds[feature];
  if (!range) return feature === 'temperature' ? [-10, 50] : [0, 300];
  const pad = Math.max((range[1] - range[0]) * 0.25, 1);
  const lower = physical?.[0] !== null && physical?.[0] !== undefined ? physical[0] : range[0] - pad;
  const upper = physical?.[1] !== null && physical?.[1] !== undefined ? physical[1] : range[1] + pad;
  return [lower, upper];
}

export function FeatureForm({
  values,
  onChange,
  metadata,
  onReset,
  onExample,
  disabled = false,
}: {
  values: FeatureValues;
  onChange: (values: FeatureValues) => void;
  metadata: Metadata | null;
  onReset: () => void;
  onExample: () => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {FEATURES.map((feature) => {
          const meta = metadata?.feature_meta[feature];
          const [sliderMin, sliderMax] = sliderBounds(feature, metadata);
          const range = metadata?.dataset.profile.feature_ranges[feature];
          const value = values[feature];
          return (
            <div key={feature} className="rounded-xl border border-forest-900/10 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <label htmlFor={`feature-${feature}`} className="text-sm font-semibold text-forest-900" title={meta?.description}>
                  {meta?.label ?? feature}
                </label>
                <span className="rounded-md bg-forest-100 px-1.5 py-0.5 text-[10px] text-forest-800">
                  {meta?.unit ?? ''}
                </span>
              </div>
              <input
                id={`feature-${feature}`}
                type="number"
                step={STEPS[feature]}
                value={Number.isFinite(value) ? value : ''}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...values, [feature]: event.target.value === '' ? Number.NaN : Number(event.target.value) })
                }
                className="input mt-2 font-mono"
                aria-label={`${meta?.label ?? feature} numeric input`}
              />
              <input
                type="range"
                min={sliderMin}
                max={sliderMax}
                step={STEPS[feature]}
                value={Number.isFinite(value) ? Math.min(Math.max(value, sliderMin), sliderMax) : sliderMin}
                disabled={disabled}
                onChange={(event) => onChange({ ...values, [feature]: Number(event.target.value) })}
                className="mt-3 w-full accent-forest-700"
                aria-label={`${meta?.label ?? feature} slider`}
              />
              <p className="mt-1 text-[11px] text-forest-800/60">
                {range ? `Dataset range: ${range[0].toFixed(1)} – ${range[1].toFixed(1)}` : 'Dataset range loading…'}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={onReset} disabled={disabled}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
        </button>
        <button type="button" className="btn-ghost" onClick={onExample} disabled={disabled}>
          <WandSparkles className="h-4 w-4" aria-hidden="true" /> Real dataset example
        </button>
      </div>
      <p className="mt-2 text-[11px] text-forest-800/60">
        Numeric inputs accept out-of-distribution values for testing; sliders only cover a padded
        dataset range.
      </p>
    </div>
  );
}
