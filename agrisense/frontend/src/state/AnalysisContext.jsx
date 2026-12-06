import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
const AnalysisContext = createContext(null);
function sameFeatures(a, b) {
    if (!a || !b)
        return false;
    return Object.keys(a).every((key) => a[key] === b[key]);
}
function toError(error) {
    if (error instanceof ApiError)
        return { status: error.status, detail: error.detail };
    if (error && typeof error === 'object' && 'detail' in error) {
        return {
            status: 'status' in error ? Number(error.status) : 0,
            detail: String(error.detail),
        };
    }
    return { status: 0, detail: error instanceof Error ? error.message : 'Unexpected frontend error.' };
}
export function AnalysisProvider({ children }) {
    const [metadata, setMetadata] = useState(null);
    const [metrics, setMetrics] = useState(null);
    const [appLoading, setAppLoading] = useState(true);
    const [appError, setAppError] = useState(null);
    const [reloadToken, setReloadToken] = useState(0);
    const [features, setFeaturesState] = useState(null);
    const [prediction, setPrediction] = useState(null);
    const [predictionFeatures, setPredictionFeatures] = useState(null);
    const [predicting, setPredicting] = useState(false);
    const [predictionError, setPredictionError] = useState(null);
    useEffect(() => {
        let active = true;
        setAppLoading(true);
        setAppError(null);
        Promise.all([api.metadata(), api.metrics()])
            .then(([meta, metricData]) => {
            if (!active)
                return;
            setMetadata(meta);
            setMetrics(metricData);
            if (meta.example_input) {
                setFeaturesState((current) => current ?? { ...meta.example_input });
            }
        })
            .catch((error) => {
            if (active)
                setAppError(toError(error));
        })
            .finally(() => {
            if (active)
                setAppLoading(false);
        });
        return () => {
            active = false;
        };
    }, [reloadToken]);
    const setFeatures = useCallback((next) => setFeaturesState(next), []);
    const resetFeatures = useCallback(() => {
        if (metadata?.example_input)
            setFeaturesState({ ...metadata.example_input });
    }, [metadata]);
    const reloadApp = useCallback(() => setReloadToken((value) => value + 1), []);
    const runPrediction = useCallback(async (input) => {
        const values = input ?? features;
        if (!values)
            return null;
        setPredicting(true);
        setPredictionError(null);
        try {
            const result = await api.predict(values, metadata?.robustness_config?.decision_stability_simulations ?? 32);
            setPrediction(result);
            setPredictionFeatures({ ...values });
            return result;
        }
        catch (error) {
            setPredictionError(toError(error));
            return null;
        }
        finally {
            setPredicting(false);
        }
    }, [features, metadata]);
    const value = useMemo(() => ({
        metadata,
        metrics,
        appLoading,
        appError,
        reloadApp,
        features,
        setFeatures,
        resetFeatures,
        prediction,
        predictionFeatures,
        predicting,
        predictionError,
        isStale: Boolean(prediction && !sameFeatures(predictionFeatures, features)),
        runPrediction,
    }), [
        metadata,
        metrics,
        appLoading,
        appError,
        reloadApp,
        features,
        setFeatures,
        resetFeatures,
        prediction,
        predictionFeatures,
        predicting,
        predictionError,
        runPrediction,
    ]);
    return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}
export function useAnalysis() {
    const context = useContext(AnalysisContext);
    if (!context)
        throw new Error('useAnalysis must be used inside AnalysisProvider.');
    return context;
}
