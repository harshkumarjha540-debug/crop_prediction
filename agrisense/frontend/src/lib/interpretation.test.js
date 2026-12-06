import { describe, expect, it } from 'vitest';
import { confidenceSupported, reasonDetail } from './interpretation';
import { abstention, metadata, recommendation } from '../test/fixtures';
describe('confidence gating', () => {
    it('withholds confidence without a prediction or metadata', () => {
        expect(confidenceSupported(null, metadata)).toBe(false);
        expect(confidenceSupported(recommendation, null)).toBe(false);
    });
    it('withholds confidence on abstention and untrusted candidates', () => {
        expect(confidenceSupported(abstention, metadata)).toBe(false);
        expect(confidenceSupported({ ...recommendation, candidates: recommendation.candidates.map((row) => ({ ...row, trusted: false })) }, metadata)).toBe(false);
    });
    it('withholds confidence for unfamiliar or unstable inputs', () => {
        expect(confidenceSupported({ ...recommendation, data_support: { ...recommendation.data_support, out_of_range_features: ['ph'] } }, metadata)).toBe(false);
        expect(confidenceSupported({
            ...recommendation,
            data_support: { ...recommendation.data_support, supported: false },
        }, metadata)).toBe(false);
        expect(confidenceSupported({ ...recommendation, stability: { ...recommendation.stability, label_retention_fraction: 0.2 } }, metadata)).toBe(false);
    });
    it('shows confidence only when every gate passes', () => {
        expect(confidenceSupported(recommendation, metadata)).toBe(true);
    });
    it('maps reason codes to plain-language explanations', () => {
        expect(reasonDetail('AMBIGUOUS_TOP_TWO').title).toBe('Closely competing crops');
        expect(reasonDetail('UNKNOWN_CODE').title).toBe('UNKNOWN_CODE');
    });
});
