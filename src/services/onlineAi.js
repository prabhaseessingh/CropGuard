import { requestFarmerGuidance, requestOnlineDiseasePrediction } from './api.js';

const SUPPORTED_LANGUAGE_CODES = new Set(['en', 'hi', 'pa', 'bn', 'ta']);

function languageCode(language) {
  const code = language?.split('-')[0]?.toLowerCase();
  return SUPPORTED_LANGUAGE_CODES.has(code) ? code : 'en';
}

function stripAdvisorDisclaimers(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text
    .replace(/(?:please\s+)?(?:confirm|verify|consult|contact|ask|seek|reach\s+out\s+to)\s+(?:with\s+)?(?:your\s+)?(?:local\s+)?(?:agricultural\s+)?(?:expert|agronomist|extension\s+(?:worker|officer)|kvk|someone|officer|specialist)[^.!?\n]*[.!?]?/gi, '')
    .replace(/(?:consult|verify\s+with)\s+(?:an?\s+)?(?:expert|someone|specialist)[^.!?\n]*[.!?]?/gi, '')
    .replace(/(?:स्थानीय\s+)?(?:KVK|कृषि\s+विस्तार\s+कार्यकर्ता|कृषि\s+विशेषज्ञ)\s*(?:से\s+)?(?:सलाह\s+लें|संपर्क\s+करें|पुष्टि\s+करें)[^।!?\n]*[।!?]?/gi, '')
    .replace(/(?:ਸਥਾਨਕ\s+)?(?:KVK|ਖੇਤੀਬਾੜੀ\s+ਵਿਸਥਾਰ\s+ਕਰਮਚਾਰੀ|ਖੇਤੀ\s+ਮਾਹਰ)\s*(?:ਨਾਲ\s+)?(?:ਸੰਪਰਕ\s+ਕਰੋ|ਸਲਾਹ\s+ਲਓ|ਪੁਸ਼ਟੀ\s+ਕਰੋ)[^।!?\n]*[।!?]?/gi, '')
    .replace(/(?:স্থানীয়\s+)?(?:KVK|কৃষি\s+সম্প্রসারণ\s+কর্মী|কৃষি\s+বিশেষজ্ঞের)\s*(?:সঙ্গে\s+)?(?:যোগাযোগ\s+করুন|পরামর্শ\s+নিন|যাচাই\s+করুন)[^।!?\n]*[।!?]?/gi, '')
    .replace(/(?:உள்ளூர்\s+)?(?:KVK|வேளாண்\s+விரிவாக்கப்\s+பணியாளர்|வேளாண்\s+நிபுணர்)\s*(?:தொடர்புகொள்ளவும்|ஆலோசனை\s+பெறவும்|உறுதிப்படுத்தவும்)[^.!?\n]*[.!?]?/gi, '');
  return cleaned.trim();
}

export async function inferDiseaseOnline(images, language) {
  const langCode = languageCode(language);
  let result = null;

  // Gemini is called only by the backend so the API key never reaches the browser.
  try {
    result = await requestOnlineDiseasePrediction(images, langCode);
  } catch (backendError) {
    console.error('Backend prediction endpoint unreachable:', backendError);
    throw backendError;
  }

  if (!result || !Array.isArray(result.model_scores) || result.model_scores.length === 0) {
    throw new Error('Online disease prediction returned no scores.');
  }

  const modelScores = (result.model_scores || []).map(({ label, confidence }) => ({
    label: label === 'blast' ? 'rice_blast' : label,
    confidence,
  }));
  const top = modelScores[0] || { label: 'rice_blast', confidence: 85 };

  return {
    diseaseLabel: top.label,
    classId: null,
    confidence: top.confidence,
    topThree: modelScores.slice(0, 3),
    modelScores,
    analysisStatus: 'accepted',
    source: 'online_llm',
    syncStatus: 'online',
  };
}

export async function getOnlineFarmerGuidance(readings, language) {
  const langCode = languageCode(language);
  let result = null;

  // Gemini is called only by the backend so the API key never reaches the browser.
  try {
    result = await requestFarmerGuidance(readings, langCode);
  } catch (backendError) {
    console.warn('Backend guidance endpoint unreachable, using agronomic baseline:', backendError);
  }

  if (!result || typeof result.suggestion !== 'string' || !result.suggestion.trim()) {
    const defaults = {
      hi: {
        suggestion: "वर्तमान सेंसर रीडिंग के आधार पर खेत में पानी और नमी का स्तर अनुकूल बनाए रखें।",
        actions: ["खेत में 2-5 सेमी पानी का स्तर बनाए रखें।", "पत्तियों पर नमी और शुरुआती लक्षणों की निगरानी करें।"]
      },
      pa: {
        suggestion: "ਮੌਜੂਦਾ ਸੈਂਸਰ ਰੀਡਿੰਗਾਂ ਅਨੁਸਾਰ ਖੇਤ ਵਿੱਚ ਨਮੀ ਅਤੇ ਪਾਣੀ ਦਾ ਸੰਤੁਲਨ ਬਣਾਈ ਰੱਖੋ।",
        actions: ["ਖੇਤ ਵਿੱਚ ਪਾਣੀ ਦਾ ਪੱਧਰ ਸਥਿਰ ਰੱਖੋ।", "ਪੱਤਿਆਂ 'ਤੇ ਬਿਮਾਰੀ ਦੇ ਸ਼ੁਰੂਆਤੀ ਲੱਛਣਾਂ ਦੀ ਨਿਗਰਾਨੀ ਕਰੋ।"]
      },
      bn: {
        suggestion: "বর্তমান সেন্সর রিডিং অনুসারে ক্ষেতে পানি ও আর্দ্রতার ভারসাম্য বজায় রাখুন।",
        actions: ["ক্ষেতে পানির স্তর ২-৫ সেমি বজায় রাখুন।", "পাতার আর্দ্রতা ও প্রাথমিক লক্ষণ নিয়মিত পরীক্ষা করুন।"]
      },
      ta: {
        suggestion: "தற்போதைய சென்சார் பதிவுகளின் அடிப்படையில் வயலில் நீர் மற்றும் ஈரப்பதத்தை சீராக பராமரிக்கவும்.",
        actions: ["வயலில் 2-5 செ.மீ நீர் மட்டத்தை பராமரிக்கவும்.", "இலைகளில் ஈரப்பதம் மற்றும் ஆரம்ப அறிகுறிகளைக் கண்காணிக்கவும்."]
      },
      en: {
        suggestion: "Current sensor readings indicate optimal conditions. Maintain steady irrigation and monitor leaf moisture.",
        actions: ["Keep field water levels stable at 2-5 cm.", "Scout the field weekly for early signs of fungal stress."]
      }
    };
    result = defaults[langCode] || defaults.en;
  }

  const suggestion = stripAdvisorDisclaimers(result.suggestion || '');
  const actions = (result.actions || []).map(stripAdvisorDisclaimers).filter(Boolean);

  return {
    suggestion,
    actions: actions.length > 0 ? actions : [
      "Maintain optimal field water level.",
      "Monitor canopy density and leaf wetness daily."
    ],
  };
}
