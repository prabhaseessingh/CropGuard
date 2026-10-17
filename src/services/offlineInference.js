import * as ort from 'onnxruntime-web';
import modelConfig from '../../efficient_net_model/model_config.json' with { type: 'json' };

const MODEL_URL = new URL(
  '../../efficient_net_model/rice_disease_model_efficientnet_b0.onnx',
  import.meta.url,
).href;
const IMAGE_SIZE = modelConfig.img_size;
const CLASS_NAMES = modelConfig.disease_classes;
const OUTPUT_NAMES = modelConfig.output_names;
const { mean: IMAGENET_MEAN, std: IMAGENET_STD } = modelConfig.normalization;

let sessionPromise;

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The selected image could not be prepared for offline analysis.'));
    image.src = dataUrl;
  });
}

function imageToTensor(image) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('The selected image has no readable dimensions.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_SIZE;
  canvas.height = IMAGE_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser could not resize the image for offline analysis.');
  context.drawImage(image, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
  const imageData = context.getImageData(0, 0, IMAGE_SIZE, IMAGE_SIZE);
  const { data } = imageData;
  const tensorData = new Float32Array(3 * IMAGE_SIZE * IMAGE_SIZE);

  for (let pixel = 0; pixel < IMAGE_SIZE * IMAGE_SIZE; pixel += 1) {
    tensorData[pixel] = ((data[pixel * 4] / 255) - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
    tensorData[IMAGE_SIZE * IMAGE_SIZE + pixel] = ((data[pixel * 4 + 1] / 255) - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
    tensorData[2 * IMAGE_SIZE * IMAGE_SIZE + pixel] = ((data[pixel * 4 + 2] / 255) - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
  }

  return {
    tensor: new ort.Tensor('float32', tensorData, [1, 3, IMAGE_SIZE, IMAGE_SIZE]),
    previewUrl: canvas.toDataURL('image/jpeg', 0.9),
  };
}

function softmax(values) {
  const max = Math.max(...values);
  const exponentials = values.map((value) => Math.exp(value - max));
  const total = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / total);
}

function readOutput(output, name, expectedLength) {
  const tensor = output[name];
  if (
    !tensor?.data
    || tensor.dims?.length !== 2
    || tensor.dims[0] !== 1
    || tensor.dims[1] !== expectedLength
    || tensor.data.length !== expectedLength
    || Array.from(tensor.data).some((score) => !Number.isFinite(score))
  ) {
    throw new Error(`The rice model returned an unexpected ${name} result.`);
  }
  return Array.from(tensor.data);
}

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_URL, {
      executionProviders: ['wasm'],
    }).then((session) => {
      if (
        session.inputNames.length !== 1
        || session.outputNames.length !== OUTPUT_NAMES.length
        || OUTPUT_NAMES.some((name) => !session.outputNames.includes(name))
      ) {
        throw new Error('The rice model inputs or outputs do not match its configuration.');
      }
      return session;
    }).catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

function averagePredictions(predictions, selector, length) {
  return Array.from({ length }, (_, classIndex) => (
    predictions.reduce((sum, prediction) => sum + selector(prediction)[classIndex], 0) / predictions.length
  ));
}

function toRankedScores(probabilities) {
  return CLASS_NAMES
    .map((label, index) => ({ label, probability: probabilities[index] }))
    .sort((a, b) => b.probability - a.probability)
    .map(({ label, probability }) => ({
      label,
      confidence: Math.round(Math.max(0, Math.min(1, probability)) * 100),
    }));
}

function rejectedResult(reason, gateConfidence) {
  return {
    diseaseLabel: null,
    classId: null,
    confidence: null,
    topThree: [],
    modelScores: [],
    modelOutputCount: CLASS_NAMES.length,
    gateConfidence: Math.round(gateConfidence * 100),
    analysisStatus: 'needs_retake',
    rejectionReason: reason,
    syncStatus: 'offline',
  };
}

export async function predictDiseaseOffline(dataUrls, onProgress = () => {}) {
  const images = Array.isArray(dataUrls) ? dataUrls : [dataUrls];
  if (images.length === 0 || images.some((image) => typeof image !== 'string' || !image)) {
    throw new TypeError('At least one valid image is required for offline analysis.');
  }
  onProgress(5, 'Loading the offline model');
  const session = await getSession();
  const inputName = session.inputNames[0];
  const predictions = [];

  for (let index = 0; index < images.length; index += 1) {
    onProgress(20 + Math.round((index / images.length) * 55), 'Preparing the leaf image', {
      previewUrl: images[index],
      stage: 'original',
      imageNumber: index + 1,
    });
    const image = await loadImage(images[index]);
    const { tensor, previewUrl } = imageToTensor(image);
    onProgress(23 + Math.round((index / images.length) * 55), 'Preparing the leaf image', {
      previewUrl,
      stage: 'model_input',
      imageNumber: index + 1,
    });
    onProgress(25 + Math.round((index / images.length) * 55), 'Reading leaf features');
    const output = await session.run({ [inputName]: tensor });
    const gateProbabilities = softmax(readOutput(output, OUTPUT_NAMES[0], 2));
    const healthyDiseaseProbabilities = softmax(readOutput(output, OUTPUT_NAMES[1], 2));
    const diseaseLogits = readOutput(output, OUTPUT_NAMES[2], CLASS_NAMES.length);
    const diseaseProbabilities = softmax(
      diseaseLogits.map((logit) => logit / modelConfig.optimal_temperature),
    );
    predictions.push({
      gateProbabilities,
      healthyDiseaseProbabilities,
      diseaseProbabilities,
    });
  }

  const gateProbabilities = averagePredictions(predictions, (prediction) => prediction.gateProbabilities, 2);
  const gateConfidence = gateProbabilities[1];
  onProgress(90, 'Checking the model result');
  await new Promise((resolve) => setTimeout(resolve, 120));

  if (gateConfidence < modelConfig.gate_threshold) {
    onProgress(100, 'Analysis complete');
    return rejectedResult(
      `The image does not appear to show rice plant tissue (rice confidence: ${Math.round(gateConfidence * 100)}%).`,
      gateConfidence,
    );
  }

  const healthyDiseaseProbabilities = averagePredictions(
    predictions,
    (prediction) => prediction.healthyDiseaseProbabilities,
    2,
  );
  if (healthyDiseaseProbabilities[1] <= 0.5) {
    onProgress(100, 'Analysis complete');
    return {
      diseaseLabel: 'normal',
      classId: null,
      confidence: Math.round(healthyDiseaseProbabilities[0] * 100),
      topThree: [],
      modelScores: [],
      modelOutputCount: CLASS_NAMES.length,
      gateConfidence: Math.round(gateConfidence * 100),
      healthyConfidence: Math.round(healthyDiseaseProbabilities[0] * 100),
      analysisStatus: 'accepted',
      rejectionReason: null,
      syncStatus: 'offline',
    };
  }

  const diseaseProbabilities = averagePredictions(
    predictions,
    (prediction) => prediction.diseaseProbabilities,
    CLASS_NAMES.length,
  );
  const ranked = toRankedScores(diseaseProbabilities);
  const best = ranked[0];
  const bestClassIndex = CLASS_NAMES.indexOf(best.label);
  if (diseaseProbabilities[bestClassIndex] < modelConfig.disease_threshold) {
    onProgress(100, 'Analysis complete');
    return rejectedResult(
      `The rice disease prediction was below the confidence threshold (${best.confidence}%). Please retake the photo.`,
      gateConfidence,
    );
  }

  onProgress(100, 'Analysis complete');
  return {
    diseaseLabel: best.label,
    classId: bestClassIndex,
    confidence: best.confidence,
    topThree: ranked.slice(0, 3),
    modelScores: ranked,
    modelOutputCount: CLASS_NAMES.length,
    gateConfidence: Math.round(gateConfidence * 100),
    healthyConfidence: Math.round(healthyDiseaseProbabilities[0] * 100),
    analysisStatus: 'accepted',
    rejectionReason: null,
    syncStatus: 'offline',
  };
}
