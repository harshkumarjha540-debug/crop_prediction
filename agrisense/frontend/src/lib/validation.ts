import type { FeatureKey, FeatureValues } from '../types';

export const FEATURE_KEYS: FeatureKey[] = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'];

export function coerceFeatureValues(input: Record<string, unknown>): FeatureValues | null {
  const result = {} as FeatureValues;
  for (const key of FEATURE_KEYS) {
    const value = input[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    result[key] = value;
  }
  return result;
}

export function validateFeatureValues(values: FeatureValues | null): string | null {
  if (!values) return 'Measurements are still loading.';
  for (const key of FEATURE_KEYS) {
    if (!Number.isFinite(values[key])) return `${key} must be a finite numeric value.`;
  }
  if (values.N < 0 || values.P < 0 || values.K < 0 || values.rainfall < 0) {
    return 'Nutrients and rainfall cannot be negative.';
  }
  if (values.humidity < 0 || values.humidity > 100) return 'Humidity must be between 0 and 100%.';
  if (values.ph < 0 || values.ph > 14) return 'Soil pH must be between 0 and 14.';
  return null;
}

export function formatMeasurement(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}
