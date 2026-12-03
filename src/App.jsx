import { BrowserRouter, Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState, useRef } from 'react'
import { addSensorData, getPreference, setPreference, clearPresentationData } from './db/indexedDB'
import Home from './pages/Home'
import Camera from './pages/Camera'
import RiskScore from './pages/RiskScore'
import Result from './pages/Result'
import Settings from './pages/Settings'
import Prevention from './pages/Prevention'
import Login from './pages/Login'
import Recover from './pages/Recover'
import Onboarding from './pages/Onboarding'
import HardwareDeploymentModal from './components/HardwareDeploymentModal'
import { useTranslation } from 'react-i18next'
import Icon from './components/Icon'
import BrandLogo from './components/BrandLogo'

// Automatically scroll to the top of the viewport & containers on route transitions
function ScrollToTop() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;

    const scrollContainers = document.querySelectorAll(
      '.app-shell, .app-shell-plain, .onboarding-shell, main, .page-container'
    );
    scrollContainers.forEach((el) => {
      el.scrollTop = 0;
    });
  }, [pathname, search]);

  return null;
}

// Wrapper to conditionally show nav + topbar based on route
function AppLayout({ children, isOnline, presentationMode, selectLanguage }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const shellRef = useRef(null);
  const hideChromeRoutes = ['/login', '/onboarding'];
  const hideChrome = hideChromeRoutes.includes(location.pathname);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (shellRef.current) {
      shellRef.current.scrollTop = 0;
    }
  }, [location.pathname, location.search]);

  if (hideChrome) {
    return (
      <div className="app-shell app-shell-plain" ref={shellRef}>
        {children}
      </div>
    );
  }

  return (
    <div className="app-shell" ref={shellRef}>
      {/* Top bar */}
      <header className="topbar">
        <div className="topbar-title-wrap">
          {location.pathname !== '/' ? (
            <NavLink to="/" className="topbar-back-btn" aria-label={t('back_to_cycle', { defaultValue: 'Back to Farm Cycle' })}>
              <span className="back-arrow">←</span>
              <span className="back-text">{t('farm_cycle', { defaultValue: 'Farm Cycle' })}</span>
            </NavLink>
          ) : (
            <div className="topbar-title">
              <BrandLogo size="sm" layout="horizontal" text={t('brand_name')} />
            </div>
          )}
        </div>
        <div className="topbar-actions">
          <label className="language-control">
            <span className="sr-only">{t('language')}</span>
            <select
              value={(i18n.resolvedLanguage || i18n.language || 'en').split('-')[0].toLowerCase()}
              onChange={selectLanguage}
              aria-label={t('language')}
            >
              <option value="en">EN</option>
              <option value="hi">हि</option>
              <option value="pa">ਪੰ</option>
              <option value="bn">বা</option>
              <option value="ta">த</option>
            </select>
          </label>
          {presentationMode && <span className="offline-pill demo-pill">{t('presentation_data')}</span>}
          <span className="offline-pill">{isOnline ? t('online') : t('offline')}</span>
          <NavLink to="/settings" className="topbar-settings-btn" aria-label={t('settings')} title={t('settings')}>
            <Icon name="settings" size={18} />
          </NavLink>
        </div>
      </header>

      {children}
    </div>
  );
}

function AppContent({ isOnline, presentationMode, selectLanguage }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [onboardingDone, setOnboardingDone] = useState(false);
  const [userLoggedIn, setUserLoggedIn] = useState(false);
  const [hardwarePrompted, setHardwarePrompted] = useState(false);
  const [showHwModal, setShowHwModal] = useState(false);

  useEffect(() => {
    // Clear any persistent storage flags so page reloads always reset to onboarding and login
    try {
      localStorage.removeItem('cropguard_onboarding_done');
      localStorage.removeItem('cropguard_logged_in');
    } catch {}
  }, []);

  useEffect(() => {
    // If currently on onboarding, allow it
    if (location.pathname === '/onboarding') {
      return;
    }

    // Always require completing onboarding first on every fresh reload/entry
    if (!onboardingDone) {
      navigate('/onboarding', { replace: true });
      return;
    }

    // If on login page and onboarding is complete, allow it
    if (location.pathname === '/login') {
      return;
    }

    // After onboarding is done, require login before internal pages can be accessed
    if (!userLoggedIn) {
      navigate('/login', { replace: true });
    }
  }, [location.pathname, onboardingDone, userLoggedIn, navigate]);

  const handleOnboardingComplete = () => {
    setOnboardingDone(true);
    navigate('/login');
  };

  const handleLoginSuccess = () => {
    setUserLoggedIn(true);
    if (!hardwarePrompted) {
      setShowHwModal(true);
    } else {
      navigate('/');
    }
  };

  const handleHardwareResponse = (isReady) => {
    setHardwarePrompted(true);
    setShowHwModal(false);
    const target = isReady
      ? '/risk-score?requestLocation=1&connectHardware=1'
      : '/risk-score?requestLocation=1';
    navigate(target);
  };

  const handleBackToOnboarding = () => {
    navigate('/onboarding');
  };

  return (
    <>
      <ScrollToTop />
      {showHwModal && (
        <HardwareDeploymentModal onSelect={handleHardwareResponse} />
      )}
      <AppLayout
        isOnline={isOnline}
        presentationMode={presentationMode}
        selectLanguage={selectLanguage}
      >
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/onboarding" element={<Onboarding onComplete={handleOnboardingComplete} />} />
          <Route path="/login" element={<Login onLoginSuccess={handleLoginSuccess} onBackToOnboarding={handleBackToOnboarding} />} />
          <Route path="/camera" element={<Camera />} />
          <Route path="/risk-score" element={<RiskScore />} />
          <Route path="/result" element={<Result />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/prevention" element={<Prevention />} />
          <Route path="/optimize" element={<Result />} />
          <Route path="/recover" element={<Recover />} />
          <Route path="/reuse" element={<Recover />} />
          <Route path="/measure" element={<Recover />} />
        </Routes>
      </AppLayout>
    </>
  );
}

function App() {
  const { t, i18n } = useTranslation();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [presentationMode, setPresentationMode] = useState(false);

  useEffect(() => {
    let active = true;
    getPreference('presentationMode').then((enabled) => {
      const isPres = enabled === true;
      if (active) setPresentationMode(isPres);
      if (!isPres) {
        clearPresentationData().catch(() => {});
      }
    });
    const updatePresentationMode = (event) => setPresentationMode(event.detail === true);
    window.addEventListener('presentationModeChanged', updatePresentationMode);
    return () => {
      active = false;
      window.removeEventListener('presentationModeChanged', updatePresentationMode);
    };
  }, []);

  async function selectLanguage(event) {
    const language = event.target.value;
    await i18n.changeLanguage(language);
    await setPreference('userLang', language);
  }

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage || i18n.language;
    document.title = t('brand_name');
  }, [i18n.language, i18n.resolvedLanguage, t]);

  useEffect(() => {
    // Global function for sensor integration -- contract unchanged.
    window.receiveSensorData = async (data) => {
      const allowed = ['temperature', 'humidity', 'soil_moisture', 'rainfall_mm'];
      const reading = Object.fromEntries(allowed.filter((key) => Number.isFinite(Number(data?.[key]))).map((key) => [key, Number(data[key])]));
      if (!Object.keys(reading).length) throw new TypeError('Sensor payload needs numeric telemetry values.');
      if (reading.humidity != null && (reading.humidity < 0 || reading.humidity > 100)) throw new RangeError('Humidity must be a percentage between 0 and 100.');
      if (reading.soil_moisture != null && (reading.soil_moisture < 0 || reading.soil_moisture > 100)) throw new RangeError('Soil moisture must be a percentage between 0 and 100.');
      if (reading.rainfall_mm != null && reading.rainfall_mm < 0) throw new RangeError('Rainfall cannot be negative.');
      if (data?.recorded_at) reading.recorded_at = new Date(data.recorded_at).toISOString();
      await addSensorData(reading);
      window.dispatchEvent(new CustomEvent('sensorDataUpdated', { detail: reading }));
    };
    return () => { delete window.receiveSensorData; };
  }, []);

  return (
    <BrowserRouter>
      <AppContent
        isOnline={isOnline}
        presentationMode={presentationMode}
        selectLanguage={selectLanguage}
      />
    </BrowserRouter>
  );
}

export default App
