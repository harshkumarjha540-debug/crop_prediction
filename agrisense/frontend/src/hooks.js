import { useCallback, useEffect, useRef, useState } from 'react';
export function useAsync(loader) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const loaderRef = useRef(loader);
    loaderRef.current = loader;
    const reload = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const result = await loaderRef.current();
            setData(result);
        }
        catch (err) {
            const detail = err && typeof err === 'object' && 'detail' in err
                ? String(err.detail)
                : 'Unexpected frontend error';
            const status = err && typeof err === 'object' && 'status' in err
                ? Number(err.status)
                : 0;
            setError({ status, detail });
        }
        finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => {
        void reload();
    }, [reload]);
    return { data, error, loading, reload };
}
