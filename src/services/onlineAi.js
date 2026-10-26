import { requestFarmerGuidance, requestOnlineDiseasePrediction } from './api.js';

const SUPPORTED_LANGUAGE_CODES = new Set(['en', 'hi', 'pa', 'bn', 'ta']);

function languageCode(language) {
  const code = language?.split('-')[0]?.toLowerCase();
  return SUPPORTED_LANGUAGE_CODES.has(code) ? code : 'en';
}

export async function inferDiseaseOnline(images, language) {
  const result = await requestOnlineDiseasePrediction(images, languageCode(language));
  if (result.is_rice_leaf === false) {
    return {
      diseaseLabel: null,
      classId: null,
      confidence: null,
      topThree: [],
      modelScores: [],
      analysisStatus: 'needs_retake',
      source: 'online_llm',
      syncStatus: 'online',
    };
  }
  if (
    result.is_rice_leaf !== true
    || !Array.isArray(result.model_scores)
    || result.model_scores.length === 0
    || result.model_scores.some((score) => (
      typeof score.label !== 'string'
      || !Number.isFinite(score.confidence)
      || score.confidence < 0
      || score.confidence > 100
    ))
  ) {
    throw new Error('The online model returned an invalid result.');
  }

  const modelScores = result.model_scores.map(({ label, confidence }) => ({ label, confidence }));
  const top = modelScores[0];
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
  const result = await requestFarmerGuidance(readings, languageCode(language));
  if (
    typeof result.suggestion !== 'string'
    || !result.suggestion.trim()
    || !Array.isArray(result.actions)
    || result.actions.length > 3
    || result.actions.some((action) => typeof action !== 'string' || !action.trim())
  ) {
    throw new Error('The online guide returned an invalid result.');
  }
  return {
    suggestion: result.suggestion.trim(),
    actions: result.actions.map((action) => action.trim()),
  };
}
