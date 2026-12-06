import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, LANGUAGE_STORAGE_KEY, LOCALES, isLocale, translate, } from './translations';
import { cropName, featureName, fertilizerName, nutrientName } from './names';
const I18nContext = createContext(null);
/** English fallback keeps shared components usable in isolated unit tests. */
const fallbackI18n = {
    locale: DEFAULT_LOCALE,
    setLocale: () => { },
    t: (text, params) => translate(text, DEFAULT_LOCALE, params),
    crop: (key) => cropName(key, DEFAULT_LOCALE),
    fertilizer: (key) => fertilizerName(key, DEFAULT_LOCALE),
    nutrient: (key) => nutrientName(key, DEFAULT_LOCALE),
    feature: (key) => featureName(key, DEFAULT_LOCALE),
    locales: LOCALES,
};
function initialLocale() {
    if (typeof window === 'undefined')
        return DEFAULT_LOCALE;
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLocale(saved) ? saved : DEFAULT_LOCALE;
}
export function I18nProvider({ children }) {
    const [locale, setLocaleState] = useState(initialLocale);
    useEffect(() => {
        document.documentElement.lang = locale;
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
    }, [locale]);
    const value = useMemo(() => ({
        locale,
        setLocale: setLocaleState,
        t: (text, params) => translate(text, locale, params),
        crop: (keyOrName) => cropName(keyOrName, locale),
        fertilizer: (key) => fertilizerName(key, locale),
        nutrient: (key) => nutrientName(key, locale),
        feature: (key) => featureName(key, locale),
        locales: LOCALES,
    }), [locale]);
    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
export function useI18n() {
    return useContext(I18nContext) ?? fallbackI18n;
}
