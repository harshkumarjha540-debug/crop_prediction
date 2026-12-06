import { Info } from 'lucide-react';
import { EmptyState, Meter, Note, Surface, formatNumber, formatPercent } from './ui';
import { confidenceSupported } from '../lib/interpretation';
import { FEATURE_KEYS, formatMeasurement, outOfObservedRange } from '../lib/validation';
import { useI18n } from '../i18n';

/**
 * Evidence panels for the crop recommendation page.
 *
 * These used to sit on the dashboard. They are grouped here so the dashboard
 * stays focused on the primary prediction, while the recommendation flow shows
 * the definition, the submitted inputs, the decision gates and validation
 * provenance alongside the result they explain.
 */

export function SuitabilityDefinition({ metadata }) {
    const { t } = useI18n();
    return (<Surface kicker={t('Definition')} title={t('What “suitability” means here')}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="space-y-4 text-sm leading-relaxed text-forest-800/80">
          <p>
            {t('This dashboard reports')} <strong>{t('evidence for a model recommendation')}</strong>
            {t(', not an agronomic suitability score. The source dataset contains historical crop labels, not field trials, yield or survival outcomes.')}
          </p>
          <div className="surface-muted p-4">
            <p className="eyebrow">{t('Documented calculation')}</p>
            <p className="mt-2 text-xs leading-relaxed">
              {t('A recommendation is available only when the calibrated model probability, top-two margin, local training support, neighbour agreement and small-change stability all pass gates selected on the validation partition.')}{' '}
              {t('Any severe gate produces “Insufficient evidence for a confident recommendation”.')}
            </p>
          </div>
        </div>
        <div className="space-y-4">
          <Note kind="warn">
            {t('A high model probability is not proof that a crop will suit a real field. Verify measurements locally and treat this as decision support only.')}
          </Note>
          <p className="text-xs leading-relaxed text-forest-800/60">
            {t('Gates: probability ≥ {probability} · margin ≥ {margin} · stability ≥ {stability}.', {
                probability: formatPercent(metadata.abstention_thresholds.min_probability, 0),
                margin: formatNumber(metadata.abstention_thresholds.min_margin, 2),
                stability: formatPercent(metadata.abstention_thresholds.min_stability, 0),
            })}{' '}
            {t(metadata.abstention_note)}
          </p>
        </div>
      </div>
    </Surface>);
}

export function InputConditions({ metadata, features }) {
    const { t, feature } = useI18n();
    const unusual = features ? outOfObservedRange(features, metadata) : [];
    return (<Surface kicker={t('Input conditions')} title={t('Measurements behind this view')}>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[540px]">
          <thead>
            <tr>
              <th>{t('Feature')}</th>
              <th>{t('Value')}</th>
              <th>{t('Observed training range')}</th>
              <th>{t('Position')}</th>
            </tr>
          </thead>
          <tbody>
            {FEATURE_KEYS.map((key) => {
                const range = metadata.dataset.profile.feature_ranges[key];
                const position = range
                    ? Math.min(1, Math.max(0, (features[key] - range[0]) / (range[1] - range[0] || 1)))
                    : 0;
                return (<tr key={key}>
                  <td className="font-medium">{feature(key)}</td>
                  <td className="tabular-nums">
                    {formatMeasurement(features[key])}{' '}
                    <span className="text-xs text-forest-800/50">{metadata.feature_meta[key].unit}</span>
                  </td>
                  <td className="tabular-nums text-forest-800/70">
                    {range ? `${formatMeasurement(range[0], 1)} – ${formatMeasurement(range[1], 1)}` : '—'}
                  </td>
                  <td className="w-32">
                    <Meter value={range ? position : null} tone={unusual.includes(key) ? 'clay' : 'forest'}/>
                  </td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
      {unusual.length > 0 && (<div className="mt-4">
        <Note kind="warn">
          {t('Outside the observed training range: {features}. These values were not clipped; the support detector evaluates them as submitted.', {
                features: unusual.map((key) => feature(key)).join(', '),
            })}
        </Note>
      </div>)}
    </Surface>);
}

export function EvidenceGates({ metadata, prediction }) {
    const { t } = useI18n();
    const showConfidence = confidenceSupported(prediction, metadata);
    const gates = prediction && metadata
        ? [
            {
                name: t('Model probability'),
                observed: showConfidence ? formatPercent(prediction.candidates[0]?.probability) : t('Withheld'),
                gate: `≥ ${formatPercent(metadata.abstention_thresholds.min_probability, 0)}`,
                passed: showConfidence,
                ratio: showConfidence ? (prediction.candidates[0]?.probability ?? 0) : null,
                note: t('Shown only after all gates pass.'),
            },
            {
                name: t('Top-two separation'),
                observed: formatNumber(prediction.top_two_margin, 3),
                gate: `≥ ${formatNumber(metadata.abstention_thresholds.min_margin, 2)}`,
                passed: prediction.top_two_margin >= metadata.abstention_thresholds.min_margin,
                ratio: Math.min(1, prediction.top_two_margin / Math.max(metadata.abstention_thresholds.min_margin, 0.01)),
            },
            {
                name: t('Local training support'),
                observed: t('{count} neighbours', { count: prediction.data_support.neighbors_within_threshold }),
                gate: `≥ ${metadata.abstention_thresholds.min_neighbors}`,
                passed: prediction.data_support.neighbors_within_threshold >= metadata.abstention_thresholds.min_neighbors,
                ratio: Math.min(1, prediction.data_support.neighbors_within_threshold /
                    Math.max(metadata.abstention_thresholds.min_neighbors, 1)),
            },
            {
                name: t('Neighbour conflict'),
                observed: formatPercent(prediction.data_support.neighbor_conflict, 0),
                gate: `≤ ${formatPercent(metadata.abstention_thresholds.max_neighbor_conflict, 0)}`,
                passed: prediction.data_support.neighbor_conflict <= metadata.abstention_thresholds.max_neighbor_conflict,
                ratio: 1 - prediction.data_support.neighbor_conflict,
            },
            {
                name: t('Small-change stability'),
                observed: prediction.stability ? formatPercent(prediction.stability.label_retention_fraction, 0) : '—',
                gate: `≥ ${formatPercent(metadata.abstention_thresholds.min_stability, 0)}`,
                passed: prediction.stability
                    ? prediction.stability.label_retention_fraction >= metadata.abstention_thresholds.min_stability
                    : false,
                ratio: prediction.stability?.label_retention_fraction ?? null,
                note: t('Simulation, not accuracy.'),
            },
        ]
        : [];
    return (<Surface kicker={t('Evidence gates')} title={t('Why the decision was accepted or withheld')}>
      {gates.length === 0 ? (<EmptyState title={t('No gates evaluated')} description={t('Run a classification to compare observed evidence with the validation-selected gates.')}/>) : (<div className="space-y-3">
        {gates.map((gate) => (<div key={gate.name} className="rounded-xl border border-forest-900/10 bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-forest-950">{gate.name}</span>
            <span className={`pill ${gate.passed ? 'bg-forest-100 text-forest-800' : 'bg-red-50 text-red-800'}`}>
              {gate.passed ? t('Pass') : t('Fail')}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-forest-800/65">
            <span>{gate.observed}</span>
            <span>{t('gate {gate}', { gate: gate.gate })}</span>
          </div>
          <div className="mt-2">
            <Meter value={gate.ratio} tone={gate.passed ? 'forest' : 'red'}/>
          </div>
          {gate.note && <p className="mt-1.5 text-[10px] text-forest-800/50">{gate.note}</p>}
        </div>))}
      </div>)}
    </Surface>);
}

export function ValidationContext({ metrics }) {
    const { t } = useI18n();
    return (<Surface kicker={t('Validation context')} title={t('How this model was checked')}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-muted p-4">
          <p className="eyebrow">{t('Held-out macro F1')}</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
            {formatPercent(metrics?.test?.macro_f1)}
          </p>
          <p className="mt-1 text-[11px] text-forest-800/60">
            {t('{count} labelled test rows', { count: metrics?.test?.samples ?? '—' })}
          </p>
        </div>
        <div className="surface-muted p-4">
          <p className="eyebrow">{t('Multiclass Brier')}</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
            {formatNumber(metrics?.test?.multiclass_brier, 3)}
          </p>
          <p className="mt-1 text-[11px] text-forest-800/60">{t('Calibration check on the held-out partition')}</p>
        </div>
        <div className="surface-muted p-4">
          <p className="eyebrow">{t('Recommendation coverage')}</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
            {formatPercent(metrics?.abstention_test?.coverage)}
          </p>
          <p className="mt-1 text-[11px] text-forest-800/60">{t('Held-out rows accepted by the gates')}</p>
        </div>
        <div className="surface-muted p-4">
          <p className="eyebrow">{t('Error among accepted')}</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-forest-950">
            {formatPercent(metrics?.abstention_test?.error_rate_among_accepted, 2)}
          </p>
          <p className="mt-1 text-[11px] text-forest-800/60">{t('Descriptive of this split, not a field risk level')}</p>
        </div>
      </div>
      <div className="mt-4 flex items-start gap-2 text-xs text-forest-800/60">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>
        <span>{metrics?.abstention_test?.note ?? t('Validation metrics describe this dataset split only.')}</span>
      </div>
    </Surface>);
}
