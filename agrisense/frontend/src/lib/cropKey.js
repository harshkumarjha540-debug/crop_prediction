/** Shared crop names sometimes appear under more than one label across the app. */
const CROP_ALIASES = {
    gram: 'chickpea',
    'chick_peas': 'chickpea',
    garbanzo: 'chickpea',
    'black_gram': 'blackgram',
    urad: 'blackgram',
    'mung_bean': 'mungbean',
    moong: 'mungbean',
    'mung_beans': 'mungbean',
    'moth_bean': 'mothbeans',
    'pigeon_pea': 'pigeonpeas',
    tur: 'pigeonpeas',
    arhar: 'pigeonpeas',
    'kidney_bean': 'kidneybeans',
    grapes: 'grapes',
    grape: 'grapes',
    paddy: 'rice',
};
export function normalizeCropKey(value) {
    const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return CROP_ALIASES[normalized] ?? normalized;
}
export function cropDetailsPath(value) {
    return `/crops/${normalizeCropKey(value)}`;
}
