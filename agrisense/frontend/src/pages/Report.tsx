import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileJson, Printer } from 'lucide-react';
import { Card, ErrorState, Loading, Note, StatusPill, formatNumber, formatPercent } from '../components/ui';
import { EvidencePanel } from '../components/EvidencePanel';
import {
  downloadText,
  exportRecordsCsv,
  exportRecordsJson,
  loadRecords,
  type FieldRecord,
} from '../lib/notebook';
import { FEATURE_KEYS } from '../lib/validation';
import type { FeatureValues, PredictionResponse } from '../types';

interface ReportData {
  title: string;
  date: string;
  notes: string;
  measurements: FeatureValues;
  prediction: PredictionResponse;
}

export function ReportPage() {
  const [searchParams] = useSearchParams();
  const recordId = searchParams.get('record');
  const [report, setReport] = useState<ReportData | null>(null);
  const [record, setRecord] = useState<FieldRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = recordId ? loadRecords().find((item) => item.id === recordId) : null;
    if (saved) {
      setRecord(saved);
      setReport({
        title: saved.fieldName,
        date: saved.date,
        notes: saved.notes,
        measurements: saved.measurements,
        prediction: saved.latestPrediction ?? saved.originalPrediction,
      });
      setLoading(false);
      return;
    }
    try {
      const raw = sessionStorage.getItem('agrisense.current-report');
      const parsed: ReportData | null = raw ? (JSON.parse(raw) as ReportData) : null;
      if (parsed?.prediction && parsed?.measurements) setReport(parsed);
      else setError('No prediction is available to report. Run a prediction first.');
    } catch {
      setError('The saved report could not be read.');
    } finally {
      setLoading(false);
    }
  }, [recordId]);

  const sourceNote = useMemo(
    () =>
      'Model probabilities are model outputs, not measured crop survival, yield or profit.',
    [],
  );

  if (loading) return <Loading label="Preparing the report from saved prediction data…" />;
  if (error) return <ErrorState message={error} />;
  if (!report) return <ErrorState message="No prediction is available to report." />;

  const { prediction, measurements } = report;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden="true" /> Print / Save as PDF
        </button>
        {record && (
          <>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => downloadText(`agrisense-${record.fieldName}.csv`, exportRecordsCsv([record]), 'text/csv;charset=utf-8')}
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => downloadText(`agrisense-${record.fieldName}.json`, exportRecordsJson([record]), 'application/json')}
            >
              <FileJson className="h-4 w-4" aria-hidden="true" /> Export JSON
            </button>
          </>
        )}
      </div>

      <article className="report-sheet rounded-3xl border border-forest-900/10 bg-white p-6 md:p-10">
        <header className="border-b border-forest-900/10 pb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-forest-700">AgriSense prediction report</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-forest-950">{report.title}</h1>
          <p className="mt-1 text-sm text-forest-800/70">Recorded {report.date}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <StatusPill status={prediction.decision_status} />
            <span className="text-sm capitalize"><strong>Decision crop:</strong> {prediction.recommended_crop ?? 'none (abstained)'}</span>
          </div>
        </header>

        <section className="mt-6">
          <h2 className="font-display text-xl font-semibold text-forest-950">Measurements</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Measurement</th><th>Value</th><th>Documented unit</th></tr></thead>
              <tbody>
                {FEATURE_KEYS.map((key) => (
                  <tr key={key}>
                    <td>{key}</td>
                    <td className="font-mono">{formatNumber(measurements[key], 3)}</td>
                    <td>{key === 'N' || key === 'P' || key === 'K' ? 'dataset nutrient scale' : key === 'temperature' ? '°C' : key === 'humidity' ? '%' : key === 'ph' ? 'pH' : 'mm'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-forest-800/60">
            Nutrient units are not documented beyond the dataset scale. Rainfall has no documented measurement period.
          </p>
        </section>

        <section className="mt-7">
          <h2 className="font-display text-xl font-semibold text-forest-950">Ranked crops and model probabilities</h2>
          <div className="mt-3 space-y-2">
            {prediction.candidates.map((candidate) => (
              <div key={candidate.crop} className="flex items-center justify-between border-b border-forest-900/10 py-2 text-sm">
                <span className="capitalize">{candidate.rank}. {candidate.crop}{!candidate.trusted && ' (untrusted model output)'}</span>
                <span className="font-mono font-semibold">{formatPercent(candidate.probability)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-forest-800/60">Top-two margin: {formatNumber(prediction.top_two_margin)} · {sourceNote}</p>
        </section>

        <section className="mt-7">
          <h2 className="font-display text-xl font-semibold text-forest-950">Warnings and abstention messages</h2>
          {prediction.warnings.length === 0 ? (
            <p className="mt-2 text-sm text-forest-800/70">No warning was recorded for this prediction.</p>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
              {prediction.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          <p className="mt-2 text-xs text-forest-800/60">Reason codes: {prediction.reason_codes.join(', ') || 'none'}</p>
        </section>

        <section className="mt-7">
          <h2 className="font-display text-xl font-semibold text-forest-950">Model identity</h2>
          <p className="mt-2 text-sm">Model version: <span className="font-mono">{prediction.model_version}</span></p>
          <p className="mt-1 text-sm">Generated: {new Date().toISOString()}</p>
          {report.notes && <p className="mt-2 text-sm text-forest-800/70">Notes: {report.notes}</p>}
        </section>

        <div className="mt-7"><Note kind="warn">{sourceNote} This report does not constitute fertilizer or farming advice.</Note></div>
      </article>

      <Card title="Supporting evidence (live from the backend)" subtitle="Five nearest training rows with their recorded crop labels">
        <EvidencePanel features={measurements} />
      </Card>
    </div>
  );
}
