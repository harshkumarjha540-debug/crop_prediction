import { bn } from './locales/bn';
import { dynamicBn, dynamicHi, dynamicMr, dynamicTa, dynamicTe } from './locales/dynamic';
import { en } from './locales/en';
import { enUi } from './locales/en_ui';
import { extraBn, extraHi, extraMr, extraTa, extraTe } from './locales/extra';
import { fixBn, fixHi, fixMr, fixTa, fixTe } from './locales/fixes';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { ta } from './locales/ta';
import { te } from './locales/te';
import { uiBn } from './locales/ui_bn';
import { uiHi } from './locales/ui_hi';
import { uiMr } from './locales/ui_mr';
import { uiTa } from './locales/ui_ta';
import { uiTe } from './locales/ui_te';
import { reasonsHi } from './locales/reasons_hi';
import { reasonsBn } from './locales/reasons_bn';
import { reasonsMr } from './locales/reasons_mr';
import { reasonsTe } from './locales/reasons_te';
import { reasonsTa } from './locales/reasons_ta';
export const LOCALES = [
    { code: 'en', label: 'English', native: 'English' },
    { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
    { code: 'bn', label: 'Bengali', native: 'বাংলা' },
    { code: 'mr', label: 'Marathi', native: 'मराठी' },
    { code: 'te', label: 'Telugu', native: 'తెలుగు' },
    { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
];
export const DEFAULT_LOCALE = 'en';
export const LANGUAGE_STORAGE_KEY = 'agrisense.language';
export function isLocale(value) {
    return LOCALES.some((locale) => locale.code === value);
}
const DICTIONARIES = {
    en: { ...en, ...enUi },
    hi: { ...dynamicHi, ...extraHi, ...hi, ...uiHi, ...reasonsHi, ...fixHi },
    bn: { ...dynamicBn, ...extraBn, ...bn, ...uiBn, ...reasonsBn, ...fixBn },
    mr: { ...dynamicMr, ...extraMr, ...mr, ...uiMr, ...reasonsMr, ...fixMr },
    te: { ...dynamicTe, ...extraTe, ...te, ...uiTe, ...reasonsTe, ...fixTe },
    ta: { ...dynamicTa, ...extraTa, ...ta, ...uiTa, ...reasonsTa, ...fixTa },
};
function normalize(value) {
    return value.replace(/\s+/g, ' ').trim();
}
export function translate(text, locale, params) {
    const key = normalize(text);
    let result = DICTIONARIES[locale][key] ?? DICTIONARIES.en[key] ?? text;
    if (params) {
        for (const [name, value] of Object.entries(params)) {
            result = result.split(`{${name}}`).join(String(value));
        }
    }
    return result;
}
