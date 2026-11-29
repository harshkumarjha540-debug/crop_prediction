import type { FeatureValues, PredictionResponse } from '../types';
import { FEATURE_KEYS } from './validation';

export interface RerunRecord {
  timestamp_utc: string;
  model_version: string;
  prediction: PredictionResponse;
}

export interface FieldRecord {
  id: string;
  fieldName: string;
  date: string;
  notes: string;
  measurements: FeatureValues;
  originalPrediction: PredictionResponse;
  latestPrediction: PredictionResponse | null;
  modelVersion: string;
  createdAt: string;
  updatedAt: string;
  reruns: RerunRecord[];
  source: 'manual' | 'demo' | 'dataset';
}

export const NOTEBOOK_STORAGE_KEY = 'agrisense.fields.v1';

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `field-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isPrediction(value: unknown): value is PredictionResponse {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PredictionResponse>;
  return (
    typeof candidate.decision_status === 'string' &&
    Array.isArray(candidate.candidates) &&
    Array.isArray(candidate.warnings) &&
    Array.isArray(candidate.reason_codes) &&
    typeof candidate.model_version === 'string'
  );
}

export function loadRecords(): FieldRecord[] {
  try {
    const raw = window.localStorage.getItem(NOTEBOOK_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is FieldRecord => {
      if (!item || typeof item !== 'object') return false;
      const record = item as Partial<FieldRecord>;
      return (
        typeof record.id === 'string' &&
        typeof record.fieldName === 'string' &&
        !!record.measurements &&
        FEATURE_KEYS.every((key) => Number.isFinite(record.measurements?.[key])) &&
        isPrediction(record.originalPrediction)
      );
    });
  } catch {
    return [];
  }
}

export function writeRecords(records: FieldRecord[]): void {
  window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(records));
}

export function createRecord(input: {
  fieldName: string;
  date: string;
  notes: string;
  measurements: FeatureValues;
  prediction: PredictionResponse;
  source?: FieldRecord['source'];
}): FieldRecord {
  const timestamp = new Date().toISOString();
  const record: FieldRecord = {
    id: newId(),
    fieldName: input.fieldName.trim() || 'Untitled field',
    date: input.date || timestamp.slice(0, 10),
    notes: input.notes,
    measurements: { ...input.measurements },
    originalPrediction: input.prediction,
    latestPrediction: input.prediction,
    modelVersion: input.prediction.model_version,
    createdAt: timestamp,
    updatedAt: timestamp,
    reruns: [],
    source: input.source ?? 'manual',
  };
  const records = loadRecords();
  writeRecords([record, ...records]);
  return record;
}

/** Reruns never overwrite the original prediction. */
export function addRerun(id: string, prediction: PredictionResponse): FieldRecord | null {
  const records = loadRecords();
  const index = records.findIndex((record) => record.id === id);
  if (index < 0) return null;
  const timestamp = new Date().toISOString();
  const rerun: RerunRecord = {
    timestamp_utc: timestamp,
    model_version: prediction.model_version,
    prediction,
  };
  const updated: FieldRecord = {
    ...records[index],
    latestPrediction: prediction,
    modelVersion: prediction.model_version,
    updatedAt: timestamp,
    reruns: [...records[index].reruns, rerun],
  };
  records[index] = updated;
  writeRecords(records);
  return updated;
}

export function updateRecord(
  id: string,
  patch: Partial<Pick<FieldRecord, 'fieldName' | 'date' | 'notes' | 'measurements'>>,
): FieldRecord | null {
  const records = loadRecords();
  const index = records.findIndex((record) => record.id === id);
  if (index < 0) return null;
  const updated: FieldRecord = {
    ...records[index],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  records[index] = updated;
  writeRecords(records);
  return updated;
}

export function deleteRecord(id: string): void {
  writeRecords(loadRecords().filter((record) => record.id !== id));
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function statusSummary(prediction: PredictionResponse): string {
  const messages = [...prediction.warnings];
  if (messages.length === 0) {
    messages.push(
      prediction.decision_status === 'abstain'
        ? 'The model abstained; no recommendation is trusted.'
        : 'No caution or abstention warning was recorded.',
    );
  }
  return messages.join(' | ');
}

/** CSV includes every warning and abstention message, not just the top crop. */
export function exportRecordsCsv(records: FieldRecord[]): string {
  const headers = [
    'id', 'field_name', 'date', 'notes', 'model_version', 'original_decision_status',
    'original_recommended_crop', 'original_warnings_and_abstention', 'original_reason_codes',
    'latest_decision_status', 'latest_warnings_and_abstention', 'rerun_count',
    'created_at', 'updated_at',
    ...FEATURE_KEYS,
    ...[1, 2, 3].flatMap((rank) => [`top_${rank}_crop`, `top_${rank}_model_probability`]),
    'support_status', 'support_distance', 'support_threshold',
  ];
  const rows = records.map((record) => {
    const prediction = record.originalPrediction;
    const latest = record.latestPrediction ?? prediction;
    return [
      record.id,
      record.fieldName,
      record.date,
      record.notes,
      record.modelVersion,
      prediction.decision_status,
      prediction.recommended_crop ?? '',
      statusSummary(prediction),
      prediction.reason_codes.join(' | '),
      latest.decision_status,
      statusSummary(latest),
      record.reruns.length,
      record.createdAt,
      record.updatedAt,
      ...FEATURE_KEYS.map((key) => record.measurements[key]),
      ...[0, 1, 2].map((index) => [
        prediction.candidates[index]?.crop ?? '',
        prediction.candidates[index]?.probability ?? '',
      ]).flat(),
      prediction.data_support.supported ? 'supported' : 'not_supported',
      prediction.data_support.distance,
      prediction.data_support.threshold,
    ].map(csvCell).join(',');
  });
  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

export function exportRecordsJson(records: FieldRecord[]): string {
  return JSON.stringify(
    {
      format: 'agrisense.field-notebook.v1',
      exported_at_utc: new Date().toISOString(),
      browser_local_notice: 'These records were exported from one browser; they are not synced to a server.',
      records,
    },
    null,
    2,
  );
}

export function downloadText(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
