import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRecentPredictions, savePrediction, getOrCreateActiveFarm } from '../db/indexedDB'
import { predictDiseaseOffline } from '../services/offlineInference'
import { inferDiseaseOnline } from '../services/onlineAi.js'
import Icon from '../components/Icon'
import { downscaleImage } from '../utils/imageUtils.js'
import ScanImage from '../components/ScanImage.jsx'

const MAX_IMAGES = 3;
const MAX_IMAGE_EDGE = 1600;
const BLUR_VARIANCE_THRESHOLD = 18;

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}

function estimateSharpness(canvas) {
  const size = 96;
  const small = document.createElement('canvas');
  small.width = size;
  small.height = size;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser could not prepare the image for quality checks.');
  ctx.drawImage(canvas, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const gray = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      const gx = gray[idx + 1] - gray[idx - 1];
      const gy = gray[idx + size] - gray[idx - size];
      const grad = Math.sqrt(gx * gx + gy * gy);
      sum += grad;
      sumSq += grad * grad;
      count++;
    }
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

function prepareImage(source, width, height) {
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the image for analysis.');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const sharpness = estimateSharpness(canvas);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.86),
    sharpness,
    isBlurry: sharpness < BLUR_VARIANCE_THRESHOLD,
  };
}

function loadFileImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`${file.name}: this image could not be opened.`));
    };
    image.src = objectUrl;
  });
}

function Camera() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [shots, setShots] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisMessage, setAnalysisMessage] = useState('');
  const [analysisPreview, setAnalysisPreview] = useState(null);
  const [analysisPreviewStage, setAnalysisPreviewStage] = useState('original');
  const [recentScansOpen, setRecentScansOpen] = useState(false);
  const [recentScans, setRecentScans] = useState([]);
  const [onlineAiConsent, setOnlineAiConsent] = useState(false);

  function analysisStatus(message) {
    const messages = {
      'Loading the offline model': t('analysis_loading_model'),
      'Preparing the leaf image': t('analysis_preparing_image'),
      'Reading leaf features': t('analysis_reading_features'),
      'Checking the model result': t('analysis_checking_result'),
      'Analysis complete': t('analysis_complete'),
    };
    return messages[message] || message;
  }

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return undefined;

    video.srcObject = stream;
    video.play().catch(() => setCameraError(t('camera_denied')));

    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [stream, t]);

  useEffect(() => () => {
    stream?.getTracks().forEach((track) => track.stop());
  }, [stream]);

  useEffect(() => {
    if (recentScansOpen) getRecentPredictions(5).then(setRecentScans);
  }, [recentScansOpen]);

  async function startCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('camera_denied'));
      return;
    }
    try {
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      setCameraReady(false);
      setStream(cameraStream);
    } catch {
      setCameraError(t('camera_denied'));
    }
  }

  function stopCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setCameraReady(false);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || !cameraReady || !video.videoWidth || !video.videoHeight) return;
    try {
      const prepared = prepareImage(video, video.videoWidth, video.videoHeight);
      setShots((current) => [...current, { ...prepared, name: `Camera photo ${current.length + 1}` }]);
      setCameraError(null);
      stopCamera();
    } catch (error) {
      setCameraError(error.message);
    }
  }

  async function handleGalleryImages(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;

    setCameraError(null);
    const availableSlots = MAX_IMAGES - shots.length;
    const filesToProcess = files.slice(0, availableSlots);
    const additions = [];
    const errors = [];

    for (const file of filesToProcess) {
      if (!file.type.startsWith('image/')) {
        errors.push(`${file.name}: choose an image file.`);
        continue;
      }
      try {
        const image = await loadFileImage(file);
        additions.push({ ...prepareImage(image, image.naturalWidth, image.naturalHeight), name: file.name });
      } catch (error) {
        errors.push(error.message);
      }
    }

    setShots((current) => [...current, ...additions].slice(0, MAX_IMAGES));
    if (files.length > availableSlots) {
      errors.push(t('max_images_warning', { count: MAX_IMAGES, defaultValue: `You can use up to ${MAX_IMAGES} photos per scan.` }));
    }
    if (errors.length) setCameraError(errors.join(' '));
  }

  async function finalizeShots(allShots) {
    if (submitting || allShots.length === 0) return;
    stopCamera();
    setSubmitting(true);
    setCameraError(null);
    setAnalysisProgress(5);
    setAnalysisMessage(t('analysis_loading_model'));
    setAnalysisPreview(allShots[0].dataUrl);
    setAnalysisPreviewStage('original');

    let record;
    try {
      const farmId = await getOrCreateActiveFarm();
      const firstPhoto = await (await fetch(allShots[0].dataUrl)).blob();
      const imageBlob = await downscaleImage(firstPhoto);
      record = await savePrediction({
        farmId,
        image: imageBlob,
        shotCount: allShots.length,
        diseaseLabel: null,
        confidence: null,
      });
      let result;
      let onlineFallback = false;
      if (onlineAiConsent && navigator.onLine) {
        setAnalysisProgress(20);
        setAnalysisMessage(t('analysis_online'));
        try {
          result = await inferDiseaseOnline(
            allShots.map((shot) => shot.dataUrl),
            i18n.resolvedLanguage || i18n.language,
          );
        } catch {
          onlineFallback = true;
        }
      }
      if (!result) {
        result = await predictDiseaseOffline(allShots.map((shot) => shot.dataUrl), (progress, message, details) => {
          setAnalysisProgress(progress);
          setAnalysisMessage(analysisStatus(message));
          if (details?.previewUrl) {
            setAnalysisPreview(details.previewUrl);
            setAnalysisPreviewStage(details.stage || 'original');
          }
        });
        result = {
          ...result,
          source: 'offline_onnx',
          syncStatus: 'offline',
          onlineFallback,
        };
      }
      await savePrediction({ ...record, ...result });
      navigate('/result');
    } catch (error) {
      if (record) {
        try {
          await savePrediction({
            ...record,
            syncStatus: 'failed',
            analysisError: error.message,
          });
        } catch (saveError) {
          setCameraError(`${error.message} ${saveError.message}`);
          setSubmitting(false);
          setAnalysisPreview(null);
          return;
        }
      }
      setCameraError(error.message || t('analysis_failed', { defaultValue: 'Image analysis failed. Please try again.' }));
      setSubmitting(false);
      setAnalysisPreview(null);
    }
  }

  function removeShot(index) {
    setShots((current) => current.filter((_, shotIndex) => shotIndex !== index));
  }

  function reset() {
    setShots([]);
    setCameraError(null);
    setAnalysisPreview(null);
    stopCamera();
  }

  return (
    <div className="page page-enter detect-page">
      <div className="stage-header-bar">
        <div className="step-tracker-pill step-tracker-predict">
          <Icon name="camera" size={14} /> PREDICT: Visual AI Diagnosis
        </div>
        <Link to="/risk-score" className="stage-nav-link">
          ← Telemetry & Risk (DETECT)
        </Link>
      </div>

      <div className="detect-heading">
        <span className="detect-eyebrow"><Icon name="leaf" size={16} /> {t('rice_health', { defaultValue: 'Rice health' })}</span>
        <h1>{t('scan_title')}</h1>
        <p className="page-subtitle">{t('scan_subtitle')}</p>
      </div>

      <div className="capture-instruction" role="status">
        <Icon name="eye" size={20} />
        <span>{t('rice_photo_tip', { defaultValue: 'Use a clear, close-up photo of one rice leaf. Keep the leaf in focus and fill the frame.' })}</span>
      </div>

      <section className="detect-workspace" aria-label={t('scan_title')}>
        <div className={`camera-preview ${!stream && shots.length === 0 ? 'camera-preview-empty' : ''}`}>
          {stream ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                onLoadedMetadata={() => setCameraReady(true)}
              />
              <div className="capture-guide" />
              <span className="shot-counter">{t('camera_live', { defaultValue: 'Camera ready' })}</span>
            </>
          ) : shots.length > 0 ? (
            <img src={shots[shots.length - 1].dataUrl} alt={t('rice_photo_preview', { defaultValue: 'Selected rice leaf photo' })} />
          ) : (
            <div className="camera-empty-state">
              <span className="camera-empty-icon"><Icon name="image" size={30} /></span>
              <strong>{t('add_rice_photo', { defaultValue: 'Add a rice leaf photo' })}</strong>
              <span>{t('photo_source_hint', { defaultValue: 'Take a photo or choose one from your device' })}</span>
            </div>
          )}
        </div>

        <div className="capture-options">
          {stream ? (
            <>
              <button className="btn btn-primary" type="button" onClick={capturePhoto} disabled={!cameraReady || shots.length >= MAX_IMAGES}>
                <Icon name="camera" size={19} /> {t('capture')}
              </button>
              <button className="btn btn-secondary" type="button" onClick={stopCamera}>
                {t('cancel', { defaultValue: 'Cancel' })}
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-primary" type="button" onClick={startCamera} disabled={shots.length >= MAX_IMAGES}>
                <Icon name="camera" size={19} /> {t('open_camera')}
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => galleryInputRef.current?.click()} disabled={shots.length >= MAX_IMAGES}>
                <Icon name="image" size={19} /> {t('choose_gallery')}
              </button>
            </>
          )}
        </div>
      </section>

      <input
        ref={galleryInputRef}
        className="sr-only"
        type="file"
        accept="image/*"
        multiple
        onChange={handleGalleryImages}
        aria-label={t('choose_gallery')}
      />

      {cameraError && <div className="quality-warning" role="alert">{cameraError}</div>}

      {shots.length > 0 && (
        <section className="selected-photos" aria-label={t('selected_photos', { defaultValue: 'Selected photos' })}>
          <div className="selected-photos-heading">
            <div>
              <h2>{t('selected_photos', { defaultValue: 'Selected photos' })}</h2>
              <p>{t('photo_count', { count: shots.length, max: MAX_IMAGES, defaultValue: `${shots.length} of ${MAX_IMAGES} photos` })}</p>
            </div>
            <span className="photo-count-badge">{shots.length}/{MAX_IMAGES}</span>
          </div>
          <div className="photo-strip">
            {shots.map((shot, index) => (
              <div className="photo-tile" key={`${shot.name}-${index}`}>
                <img src={shot.dataUrl} alt={shot.name} />
                <button
                  className="photo-remove"
                  type="button"
                  onClick={() => removeShot(index)}
                  aria-label={t('remove_photo', { number: index + 1, defaultValue: `Remove photo ${index + 1}` })}
                >
                  <Icon name="trash" size={16} />
                </button>
                {shot.isBlurry && <span className="photo-blur-flag">{t('blurry_short', { defaultValue: 'Blurry' })}</span>}
              </div>
            ))}
          </div>
          {shots.some((shot) => shot.isBlurry) && (
            <p className="quality-inline-warning">{t('quality_warning')}</p>
          )}
          {shots.length < MAX_IMAGES && !stream && (
            <button className="add-another-photo" type="button" onClick={() => galleryInputRef.current?.click()}>
              <Icon name="plus" size={17} /> {t('add_another_photo', { defaultValue: 'Add another photo' })}
            </button>
          )}
        </section>
      )}

      {/* Primary Action Button (Prominent right below photo workspace) */}
      <div className="card">
        <label style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={onlineAiConsent}
            onChange={(event) => setOnlineAiConsent(event.target.checked)}
            disabled={submitting}
          />
          <span>{t('online_ai_consent')}</span>
        </label>
        <p className="settings-note">{t('online_ai_privacy')}</p>
      </div>

      <div className="detect-note">
        <Icon name="info" size={17} />
        <span>{t('local_image_note', { defaultValue: 'Photos are resized on this device before analysis. Your images are not uploaded for detection.' })}</span>
      </div>

      <div className="model-readiness-warning" role="note">
        <Icon name="alert" size={18} />
        <span>{t('rice_model_warning', { defaultValue: 'Rice detection is not ready yet: the connected model still recognizes tomato diseases. Replace it with a rice model before relying on results.' })}</span>
      </div>

      <button
        className="btn btn-primary detect-submit"
        type="button"
        onClick={() => finalizeShots(shots)}
        disabled={!shots.length || submitting || Boolean(stream)}
        style={{ marginTop: '0.8rem' }}
      >
        <Icon name="scan" size={19} /> {submitting ? t('analysis_reading_features') : t('detect_action', { defaultValue: 'Detect Disease' })}
      </button>

      {!submitting && shots.length > 0 && (
        <button className="btn btn-secondary detect-reset" type="button" onClick={reset} style={{ marginTop: '0.5rem' }}>
          {t('scan_again')}
        </button>
      )}

      {submitting && (
        <div className="card detect-progress" role="status" aria-live="polite">
          {analysisPreview && (
            <div className="analysis-vision">
              <div className="analysis-vision-heading">
                <span>{t('analysis_model_view')}</span>
                <span className="analysis-vision-stage">
                  {analysisPreviewStage === 'model_input' ? t('analysis_model_input') : t('analysis_original_image')}
                </span>
              </div>
              <img src={analysisPreview} alt={t('analysis_model_view')} />
              <p>{t('analysis_model_view_note')}</p>
            </div>
          )}
          <span className="status-pill status-pending pulse"><Icon name="clock" size={14} /> {analysisProgress}/100%</span>
          <p style={{ marginTop: '0.6rem' }}>{analysisMessage}</p>
          <div className="confidence-track" style={{ marginTop: '0.8rem' }}>
            <div className="confidence-fill" style={{ width: `${analysisProgress}%`, background: 'var(--vine)' }} />
          </div>
        </div>
      )}

      {/* Helpful Farmer Guidance & Technical Notes */}
      <div className="detect-note" style={{ marginTop: '1rem' }}>
        <Icon name="info" size={17} />
        <span>{t('local_image_note', { defaultValue: 'Photos are resized on this device before analysis. Your images are not uploaded for detection.' })}</span>
      </div>

      <div className="model-readiness-warning" role="note">
        <Icon name="alert" size={18} />
        <span>{t('rice_model_warning', { defaultValue: 'Rice detection is not ready yet: the connected model still recognizes tomato diseases. Replace it with a rice model before relying on results.' })}</span>
      </div>

      <button
        className="scan-history-toggle detect-history-toggle"
        type="button"
        aria-expanded={recentScansOpen}
        onClick={() => setRecentScansOpen((open) => !open)}
      >
        <span><Icon name="clock" size={17} /> {t('recent_scans')}</span>
        <Icon name="plus" size={17} className={recentScansOpen ? 'rotate-45' : ''} />
      </button>
      {recentScansOpen && (
        <div className="scan-history card">
          {recentScans.length === 0 && (
            <div className="empty-state">
              <Icon name="leaf" className="empty-icon" size={34} />
              <p>{t('no_scans_yet')}</p>
            </div>
          )}
          {recentScans.map((scan) => (
            <div className="list-row" key={scan.clientId}>
              <ScanImage className="list-thumb" image={scan.image} />
              <div style={{ flex: 1 }}>
                <div className="scan-history-name">{scan.diseaseLabel ? t(`disease_${scan.diseaseLabel}`, { defaultValue: scan.diseaseLabel }) : t('analysis_pending')}</div>
                <div className="scan-history-time">{formatTime(scan.createdAt)}</div>
              </div>
              <span className={`status-pill ${scan.syncStatus === 'synced' || scan.syncStatus === 'offline' ? 'status-synced' : 'status-pending'}`}>
                <Icon name={scan.syncStatus === 'synced' || scan.syncStatus === 'offline' ? 'check' : 'clock'} size={15} />
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Sequential Next Step Banner: PREDICT -> PREVENT */}
      <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #1c3628 0%, #29523c 100%)', marginTop: '1.25rem' }}>
        <span className="next-step-badge">
          {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
        </span>
        <div className="next-step-title">
          {t('next_to_prevent_title', { defaultValue: 'Field Hygiene & Cultural Habits (PREVENT)' })}
        </div>
        <div className="next-step-desc">
          {t('next_to_prevent_desc', { defaultValue: 'View sanitation protocols, seed treatments, water aeration, and preventative habits to stop disease recurrence.' })}
        </div>
        <Link to="/prevention" className="next-step-btn">
          <Icon name="shield" size={19} /> {t('proceed_to_step_3', { defaultValue: 'View Prevention Habits →' })}
        </Link>
      </div>
    </div>
  )
}

export default Camera
