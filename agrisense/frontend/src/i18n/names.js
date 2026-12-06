const CROPS = {
    en: {},
    hi: {
        apple: 'सेब', banana: 'केला', bajra: 'बाजरा', barley: 'जौ', blackgram: 'उड़द', castorseed: 'अरंडी',
        chickpea: 'चना', gram: 'चना', coconut: 'नारियल', coffee: 'कॉफी', cotton: 'कपास', grapes: 'अंगूर',
        groundnut: 'मूँगफली', guarseed: 'ग्वार', jowar: 'ज्वार', jute: 'जूट', kidneybeans: 'राजमा',
        lentil: 'मसूर', linseed: 'अलसी', maize: 'मक्का', mango: 'आम', mesta: 'मेस्टा', moong: 'मूँग',
        mungbean: 'मूँग', mothbeans: 'मोठ', muskmelon: 'खरबूजा', nigerseed: 'नाइजर बीज',
        other_pulses: 'अन्य दालें', orange: 'संतरा', papaya: 'पपीता', pigeonpeas: 'अरहर', tur: 'अरहर',
        pomegranate: 'अनार', ragi: 'रागी', rapeseed_mustard: 'सरसों', rice: 'धान', safflower: 'कुसुम',
        sannhemp: 'सनई', sesamum: 'तिल', small_millets: 'छोटे मिलेट', soybean: 'सोयाबीन',
        sugarcane: 'गन्ना', sunflower: 'सूरजमुखी', tobacco: 'तंबाकू', urad: 'उड़द', watermelon: 'तरबूज', wheat: 'गेहूँ',
    },
    bn: {
        apple: 'আপেল', banana: 'কলা', bajra: 'বাজরা', barley: 'যব', blackgram: 'উড়দ', castorseed: 'রেড়ি',
        chickpea: 'ছোলা', gram: 'ছোলা', coconut: 'নারিকেল', coffee: 'কফি', cotton: 'তুলা', grapes: 'আঙুর',
        groundnut: 'চিনাবাদাম', guarseed: 'গুয়ার', jowar: 'জোয়ার', jute: 'পাট', kidneybeans: 'রাজমা',
        lentil: 'মসুর', linseed: 'তিসি', maize: 'ভুট্টা', mango: 'আম', mesta: 'মেস্টা', moong: 'মুগ',
        mungbean: 'মুগ', mothbeans: 'মটর', muskmelon: 'খরমুজ', nigerseed: 'নাইজার বীজ',
        other_pulses: 'অন্যান্য ডাল', orange: 'কমলা', papaya: 'পেঁপে', pigeonpeas: 'অড়হর', tur: 'অড়হর',
        pomegranate: 'ডালিম', ragi: 'রাগি', rapeseed_mustard: 'সরিষা', rice: 'ধান', safflower: 'কুসুম',
        sannhemp: 'সন', sesamum: 'তিল', small_millets: 'ছোট মিলেট', soybean: 'সয়াবিন',
        sugarcane: 'আখ', sunflower: 'সূর্যমুখী', tobacco: 'তামাক', urad: 'উড়দ', watermelon: 'তরমুজ', wheat: 'গম',
    },
    mr: {
        apple: 'सफरचंद', banana: 'केळी', bajra: 'बाजरा', barley: 'जव', blackgram: 'उडद', castorseed: 'एरंडी',
        chickpea: 'हरभरा', gram: 'हरभरा', coconut: 'नारळ', coffee: 'कॉफी', cotton: 'कापूस', grapes: 'द्राक्ष',
        groundnut: 'भुइमूग', guarseed: 'गवार', jowar: 'ज्वारी', jute: 'जूट', kidneybeans: 'राजमा',
        lentil: 'मसूर', linseed: 'अळशी', maize: 'मक्का', mango: 'आंबा', mesta: 'मेस्टा', moong: 'मूग',
        mungbean: 'मूग', mothbeans: 'मोठ', muskmelon: 'खरबूज', nigerseed: 'नाइजर बियाणे',
        other_pulses: 'इतर कडधान्ये', orange: 'संत्रा', papaya: 'पपई', pigeonpeas: 'तूर', tur: 'तूर',
        pomegranate: 'डाळिंब', ragi: 'रागी', rapeseed_mustard: 'मोहरी', rice: 'तांदूळ', safflower: 'करडाई',
        sannhemp: 'सनई', sesamum: 'तीळ', small_millets: 'लहान धान्ये', soybean: 'सोयाबीन',
        sugarcane: 'ऊस', sunflower: 'सूर्यफूल', tobacco: 'तंबाखू', urad: 'उडद', watermelon: 'कलिंगड', wheat: 'गहू',
    },
    te: {
        apple: 'యాపిల్', banana: 'అరటి', bajra: 'సజ్జ', barley: 'బార్లీ', blackgram: 'ఉద్దు', castorseed: 'కస్టర్ బీన్స్',
        chickpea: 'శనగ', gram: 'శనగ', coconut: 'కొబ్బరి', coffee: 'కాఫీ', cotton: 'పత్తి', grapes: 'ద్రాక్ష',
        groundnut: 'వేరుశెనగ', guarseed: 'గ్వార్', jowar: 'జొన్న', jute: 'జనపనార', kidneybeans: 'కిడ్నీ బీన్స్',
        lentil: 'మసూర్', linseed: 'అవిసె', maize: 'మొక్కజొన్న', mango: 'మామిడి', mesta: 'మెస్టా', moong: 'పెసర',
        mungbean: 'పెసర', mothbeans: 'మోత్ బీన్స్', muskmelon: 'ఖర్బూజా', nigerseed: 'నైజర్ గింజలు',
        other_pulses: 'ఇతర పప్పులు', orange: 'నారింజ', papaya: 'పప్పా', pigeonpeas: 'కంది', tur: 'కంది',
        pomegranate: 'దానిమ్మ', ragi: 'రాగి', rapeseed_mustard: 'ఆవాలు', rice: 'వరి', safflower: 'కుసుమ',
        sannhemp: 'సన్నహెంప్', sesamum: 'నువ్వులు', small_millets: 'చిన్న గింజలు', soybean: 'సోయాబీన్',
        sugarcane: 'చెరకు', sunflower: 'సూర్యకాంతి', tobacco: 'పొగాకు', urad: 'ఉద్దు', watermelon: 'పుచ్చకాయ', wheat: 'గోధుమ',
    },
    ta: {
        apple: 'ஆப்பிள்', banana: 'வாழை', bajra: 'கம்பு', barley: 'பார்லி', blackgram: 'உளுந்து', castorseed: 'ஆமணக்கு',
        chickpea: 'கடலை', gram: 'கடலை', coconut: 'தேங்காய்', coffee: 'காபி', cotton: 'பருத்தி', grapes: 'திராட்சை',
        groundnut: 'நிலக்கடலை', guarseed: 'குவார்', jowar: 'சோளம்', jute: 'சணல்', kidneybeans: 'கிட்னி பீன்ஸ்',
        lentil: 'மசூர்', linseed: 'ஆளி', maize: 'சோளம்', mango: 'மாங்காய்', mesta: 'மெஸ்டா', moong: 'பயிறு',
        mungbean: 'பயிறு', mothbeans: 'மோத் பீன்ஸ்', muskmelon: 'முலாம்பழம்', nigerseed: 'நைஜர் விதை',
        other_pulses: 'பிற பயிறு வகைகள்', orange: 'ஆரஞ்சு', papaya: 'பப்பாளி', pigeonpeas: 'துர்', tur: 'துர்',
        pomegranate: 'மாதுளை', ragi: 'கேழ்வரகு', rapeseed_mustard: 'கடுகு', rice: 'அரிசி', safflower: 'குசும்பா',
        sannhemp: 'சன்னஞ்செடி', sesamum: 'எள்', small_millets: 'சிறு தானியங்கள்', soybean: 'சோயாபீன்',
        sugarcane: 'கரும்பு', sunflower: 'சூரியகாந்தி', tobacco: 'புகையிலை', urad: 'உளுந்து', watermelon: 'தர்பூசணி', wheat: 'கோதுமை',
    },
};
const FERTILIZERS = {
    en: {},
    hi: {
        urea: 'यूरिया', ssp: 'सिंगल सुपर फॉस्फेट (SSP)', mop: 'म्युरिएट ऑफ पोटाश (MOP)',
    },
    bn: {
        urea: 'ইউরিয়া', ssp: 'সিংগেল সুপার ফসফেট (SSP)', mop: 'মিউরিয়েট অফ পটাশ (MOP)',
    },
    mr: {
        urea: 'यूरिया', ssp: 'सिंगल सुपर फॉस्फेट (SSP)', mop: 'म्युरिएट ऑफ पोटाश (MOP)',
    },
    te: {
        urea: 'యూరియా', ssp: 'సింగిల్ సూపర్ ఫాస్ఫేట్ (SSP)', mop: 'మ్యూరియేట్ ఆఫ్ పొటాష్ (MOP)',
    },
    ta: {
        urea: 'யூரியா', ssp: 'சிங்கிள் சூப்பர் பாஸ்பேட் (SSP)', mop: 'முரியேட் ஆஃப் பொட்டாஷ் (MOP)',
    },
};
const NUTRIENTS = {
    en: {},
    hi: {
        N: 'नाइट्रोजन', P: 'फॉस्फोरस', K: 'पोटैशियम', P2O5: 'फॉस्फेट (P₂O₅)', K2O: 'पोटाश (K₂O)',
    },
    bn: {
        N: 'নাইট্রোজেন', P: 'ফসফরাস', K: 'পটাশিয়াম', P2O5: 'ফসফেট (P₂O₅)', K2O: 'পটাশ (K₂O)',
    },
    mr: {
        N: 'नायट्रोजन', P: 'फॉस्फोरस', K: 'पोटॅशियम', P2O5: 'फॉस्फेट (P₂O₅)', K2O: 'पोटाश (K₂O)',
    },
    te: {
        N: 'నత్రజని', P: 'ఫాస్ఫరస్', K: 'పొటాషియం', P2O5: 'ఫాస్ఫేట్ (P₂O₅)', K2O: 'పొటాష్ (K₂O)',
    },
    ta: {
        N: 'நைட்ரஜன்', P: 'பாஸ்பரஸ்', K: 'பொட்டாசியம்', P2O5: 'பாஸ்பேட் (P₂O₅)', K2O: 'பொட்டாஷ் (K₂O)',
    },
};
function normalize(value) {
    return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
}
function lookup(map, value, locale) {
    const key = normalize(value);
    return map[locale][key] ?? map.en[key] ?? value;
}
const FEATURE_NAMES = {
    en: {},
    hi: {
        nitrogen: 'नाइट्रोजन', phosphorus: 'फॉस्फोरस', potassium: 'पोटैशियम',
        temperature: 'तापमान', humidity: 'आर्द्रता', ph: 'मिट्टी का pH', rainfall: 'वर्षा',
    },
    bn: {
        nitrogen: 'নাইট্রোজেন', phosphorus: 'ফসফরাস', potassium: 'পটাশিয়াম',
        temperature: 'তাপমাত্রা', humidity: 'আর্দ্রতা', ph: 'মাটির pH', rainfall: 'বৃষ্টিপাত',
    },
    mr: {
        nitrogen: 'नायट्रोजन', phosphorus: 'फॉस्फोरस', potassium: 'पोटॅशियम',
        temperature: 'तापमान', humidity: 'आर्द्रता', ph: 'मातीचा pH', rainfall: 'पाऊस',
    },
    te: {
        nitrogen: 'నత్రజని', phosphorus: 'ఫాస్ఫరస్', potassium: 'పొటాషియం',
        temperature: 'ఉష్ణోగ్రత', humidity: 'తేమ', ph: 'మట్టి pH', rainfall: 'వర్షపాతం',
    },
    ta: {
        nitrogen: 'நைட்ரஜன்', phosphorus: 'பாஸ்பரஸ்', potassium: 'பொட்டாசியம்',
        temperature: 'வெப்பநிலை', humidity: 'ஈரப்பதம்', ph: 'மண் pH', rainfall: 'மழைப்பொழிவு',
    },
};
export function cropName(keyOrName, locale) {
    return lookup(CROPS, keyOrName, locale);
}
export function featureName(key, locale) {
    return lookup(FEATURE_NAMES, key, locale);
}
export function fertilizerName(key, locale) {
    return lookup(FERTILIZERS, key, locale);
}
export function nutrientName(key, locale) {
    return lookup(NUTRIENTS, key, locale);
}
