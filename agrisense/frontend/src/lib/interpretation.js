export const REASON_TEXT = {
    OUT_OF_TRAINING_RANGE: {
        title: 'Outside the observed range',
        detail: 'At least one measurement is beyond the minimum or maximum seen in the training data.',
        kind: 'Unfamiliar input',
    },
    LOW_DATA_SUPPORT: {
        title: 'Low data support',
        detail: 'Few labelled training examples resemble this combination of measurements.',
        kind: 'Unfamiliar input',
    },
    SPARSE_LOCAL_NEIGHBORS: {
        title: 'Sparse local neighbours',
        detail: 'Not enough nearby labelled training rows fall within the support-distance gate.',
        kind: 'Unfamiliar input',
    },
    CONFLICTING_LOCAL_LABELS: {
        title: 'Conflicting local labels',
        detail: 'Nearby training rows disagree about the crop label.',
        kind: 'Unfamiliar input',
    },
    LOW_MODEL_PROBABILITY: {
        title: 'Low model probability',
        detail: "The calibrated model does not concentrate probability on a single crop.",
        kind: 'Low confidence',
    },
    AMBIGUOUS_TOP_TWO: {
        title: 'Closely competing crops',
        detail: 'The top two crops are closer together than the validation-selected margin gate allows.',
        kind: 'Close predictions',
    },
    UNSTABLE_UNDER_PERTURBATION: {
        title: 'Unstable under small changes',
        detail: 'Small bounded measurement changes frequently changed the predicted crop.',
        kind: 'Unstable prediction',
    },
};
/** Confidence is shown only when every validation-supported gate has passed. */
export function confidenceSupported(prediction, metadata) {
    if (!prediction || !metadata)
        return false;
    if (prediction.decision_status !== 'recommendation_available')
        return false;
    if (!prediction.recommended_crop)
        return false;
    if (!prediction.candidates[0]?.trusted)
        return false;
    if (!prediction.data_support.supported)
        return false;
    if (prediction.data_support.out_of_range_features.length > 0)
        return false;
    const stability = prediction.stability?.label_retention_fraction;
    if (stability === undefined || stability < metadata.abstention_thresholds.min_stability)
        return false;
    return true;
}
export function reasonDetail(code) {
    return REASON_TEXT[code] ?? { title: code, detail: 'Decision gate triggered.', kind: 'Other' };
}
