import { CircleAlert, Leaf } from 'lucide-react';
import type { FertilizerGuide } from '../types';
import { Card, Note, formatNumber, formatPercent } from './ui';

const STATUS_STYLE: Record<string, string> = {
  low: 'bg-amber-100 text-amber-700',
  high: 'bg-red-100 text-red-700',
  typical: 'bg-forest-100 text-forest-800',
};

const STATUS_LABEL: Record<string, string> = {
  low: 'Low vs crop examples',
  high: 'High vs crop examples',
  typical: 'Typical range',
};

const EMPHASIS_LABEL: Record<string, string> = {
  n_focused: 'Nitrogen-focused discussion',
  p_focused: 'Phosphorus-focused discussion',
  k_focused: 'Potassium-focused discussion',
  multi_nutrient_focus: 'Multi-nutrient discussion',
  no_extra_nutrient_indicated: 'No extra nutrient indicated by this comparison',
  balanced_npk: 'Balanced NPK discussion',
  unavailable: 'Comparison unavailable',
};

export function FertilizerGuidePanel({ guide }: { guide: FertilizerGuide }) {
  return (
    <Card
      title="Fertilizer nutrient focus"
      subtitle={`Dataset comparison for ${guide.crop.replace(/_/g, ' ')} · ${guide.source_crop_rows} recorded examples`}
      action={
        <span className="chip bg-forest-100 text-forest-800">
          <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
          {EMPHASIS_LABEL[guide.emphasis] ?? guide.emphasis.replace(/_/g, ' ')}
        </span>
      }
    >
      <p className="text-sm font-semibold text-forest-900">{guide.headline}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {guide.nutrients.map((row) => (
          <div key={row.nutrient} className="rounded-xl border border-forest-900/10 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-forest-900">{row.label} ({row.nutrient})</span>
              <span className={`chip ${STATUS_STYLE[row.status] ?? 'bg-slate-100 text-slate-700'}`}>
                {STATUS_LABEL[row.status] ?? row.status}
              </span>
            </div>
            <p className="mt-2 font-mono text-lg text-forest-950">{formatNumber(row.value, 1)}</p>
            <p className="text-[11px] text-forest-800/60">
              Crop median {formatNumber(row.crop_median, 1)} · your percentile {formatPercent(row.percentile, 0)}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-forest-800/70">{row.interpretation}</p>
          </div>
        ))}
      </div>

      <ul className="mt-4 space-y-2">
        {guide.advice.map((item) => (
          <li key={item} className="flex gap-2 text-sm text-forest-900">
            <Leaf className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-3">
        {guide.caveats.map((item) => (
          <Note key={item} kind="warn">{item}</Note>
        ))}
        <div className="flex gap-2 rounded-xl border border-red-900/15 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-900">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{guide.disclaimer}</p>
        </div>
      </div>
    </Card>
  );
}
