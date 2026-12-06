import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
const AuthContext = createContext(null);
function toError(error) {
    if (error instanceof ApiError)
        return { status: error.status, detail: error.detail };
    return { status: 0, detail: error instanceof Error ? error.message : 'Unexpected error.' };
}
export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [latestRecommendation, setLatestRecommendation] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [authError, setAuthError] = useState(null);
    const refreshAuth = useCallback(async () => {
        setAuthLoading(true);
        setAuthError(null);
        try {
            const data = await api.me();
            setUser(data.user);
            setLatestRecommendation(data.latest_recommendation);
        }
        catch (error) {
            setAuthError(toError(error));
            setUser(null);
            setLatestRecommendation(null);
        }
        finally {
            setAuthLoading(false);
        }
    }, []);
    useEffect(() => {
        void refreshAuth();
    }, [refreshAuth]);
    const login = useCallback(async (email, password) => {
        setAuthError(null);
        try {
            const result = await api.login({ email, password });
            setUser(result.user);
            const data = await api.me();
            setUser(data.user);
            setLatestRecommendation(data.latest_recommendation);
            return result.user;
        }
        catch (error) {
            setAuthError(toError(error));
            throw error;
        }
    }, []);
    const register = useCallback(async (name, email, password) => {
        setAuthError(null);
        try {
            const result = await api.register({ name, email, password });
            setUser(result.user);
            const data = await api.me();
            setUser(data.user);
            setLatestRecommendation(data.latest_recommendation);
            return result.user;
        }
        catch (error) {
            setAuthError(toError(error));
            throw error;
        }
    }, []);
    const logout = useCallback(async () => {
        setAuthError(null);
        try {
            await api.logout();
        }
        finally {
            setUser(null);
            setLatestRecommendation(null);
        }
    }, []);
    const value = useMemo(() => ({ user, latestRecommendation, authLoading, authError, refreshAuth, login, register, logout }), [user, latestRecommendation, authLoading, authError, refreshAuth, login, register, logout]);
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx)
        throw new Error('useAuth must be used inside AuthProvider.');
    return ctx;
}
