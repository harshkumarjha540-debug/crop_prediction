import { beforeEach, describe, expect, it } from 'vitest';
import type { FeatureValues, PredictionResponse } from '../types';
import {
  NOTEBOOK_STORAGE_KEY,
  addRerun,
  createRecord,
  deleteRecord,
  exportRecordsCsv,
  exportRecordsJson,
  loadRecords,
  updateRecord,
} from './notebook';

const VALUES: FeatureValues = {
  N: 90,
  P: 42,
  K: 43,
  temperature: 20.88,
  humidity: 82,
  ph: 6.5,
  rainfall: 202.9,
};

function prediction(status: 'caution' | 'abstain'): PredictionResponse {
  return {
    decision_status: status,
    recommended_crop: status === 'caution' ? 'rice' : null,
    candidates: [{ crop: 'rice', probability: 0.42, rank: 1, trusted: status !== 'abstain', display_note: null }],
    probabilities: { rice: 0.42 },
    top_two_margin: 0.02,
    data_support: {
      supported: false,
      distance: 2,
      threshold: 1,
      neighbors_within_threshold: 1,
      neighbor_labels: ['rice'],
      neighbor_agreement: 1,
      neighbor_conflict: 0,
      nearest_training_crop: 'rice',
      out_of_range_features: ['ph'],
    },
    stability: null,
    warnings: ['Nearby training examples disagree about the crop label.'],
    reason_codes: ['AMBIGUOUS_TOP_TWO', 'OUT_OF_TRAINING_RANGE'],
    model_version: 'agrisense-1.0.0',
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('browser-local field notebook', () => {
  it('creates, updates and deletes records', () => {
    const record = createRecord({
      fieldName: 'North plot',
      date: '2026-11-27',
      notes: 'First observation',
      measurements: VALUES,
      prediction: prediction('caution'),
    });
    expect(loadRecords()).toHaveLength(1);
    const updated = updateRecord(record.id, { fieldName: 'Renamed plot' });
    expect(updated?.fieldName).toBe('Renamed plot');
    deleteRecord(record.id);
    expect(loadRecords()).toHaveLength(0);
  });

  it('preserves the original prediction when a rerun is added', () => {
    const record = createRecord({
      fieldName: 'Plot A',
      date: '2026-11-27',
      notes: '',
      measurements: VALUES,
      prediction: prediction('caution'),
    });
    const rerun = prediction('abstain');
    const updated = addRerun(record.id, rerun);
    expect(updated?.originalPrediction.decision_status).toBe('caution');
    expect(updated?.latestPrediction?.decision_status).toBe('abstain');
    expect(updated?.reruns).toHaveLength(1);
  });

  it('keeps caution and abstention messages in CSV and JSON exports', () => {
    const record = createRecord({
      fieldName: 'Plot B',
      date: '2026-11-27',
      notes: '',
      measurements: VALUES,
      prediction: prediction('caution'),
    });
    addRerun(record.id, prediction('abstain'));
    const records = loadRecords();
    const csv = exportRecordsCsv(records);
    const json = exportRecordsJson(records);
    expect(csv).toContain('Nearby training examples disagree about the crop label.');
    expect(csv).toContain('AMBIGUOUS_TOP_TWO');
    expect(csv).toContain('OUT_OF_TRAINING_RANGE');
    expect(json).toContain('Nearby training examples disagree about the crop label.');
    expect(json).toContain('"decision_status": "abstain"');
    expect(json).toContain('agrisense-1.0.0');
    expect(JSON.parse(json).records[0].reruns).toHaveLength(1);
  });

  it('ignores malformed browser data instead of crashing', () => {
    window.localStorage.setItem(NOTEBOOK_STORAGE_KEY, '{not json');
    expect(loadRecords()).toEqual([]);
  });
});
