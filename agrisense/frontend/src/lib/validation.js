export const FEATURE_KEYS = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'];
const FALLBACK_BOUNDS = {
    N: [0, null],
    P: [0, null],
    K: [0, null],
    temperature: [null, null],
    humidity: [0, 100],
    ph: [0, 14],
    rainfall: [0, null],
};
export function validateFeatureValues(values, metadata) {
    const errors = {};
    if (!values) {
        for (const key of FEATURE_KEYS)
            errors[key] = 'Measurement is required.';
        return { errors, valid: false };
    }
    const bounds = metadata?.physical_bounds ?? FALLBACK_BOUNDS;
    for (const key of FEATURE_KEYS) {
        const value = values[key];
        if (!Number.isFinite(value)) {
            errors[key] = 'Enter a finite numeric value.';
            continue;
        }
        const [low, high] = bounds[key] ?? FALLBACK_BOUNDS[key];
        if (low !== null && value < low)
            errors[key] = `Must be at least ${low}.`;
        else if (high !== null && value > high)
            errors[key] = `Must be at most ${high}.`;
    }
    return { errors, valid: Object.keys(errors).length === 0 };
}
export function outOfObservedRange(values, metadata) {
    if (!metadata)
        return [];
    return FEATURE_KEYS.filter((key) => {
        const range = metadata.dataset.profile.feature_ranges[key];
        const value = values[key];
        return Boolean(range) && Number.isFinite(value) && (value < range[0] || value > range[1]);
    });
}
export function formatMeasurement(value, digits = 2) {
    return value !== null && value !== undefined && Number.isFinite(value) ? value.toFixed(digits) : '—';
}
