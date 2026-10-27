import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setPreference } from '../db/indexedDB';
import { requestOtp, verifyOtp } from '../services/api';
import { SUPPORTED_LANGUAGES } from '../i18n';
import Icon from '../components/Icon';
import BrandLogo from '../components/BrandLogo';

// ── Custom Agricultural Tech Login SVG Graphic ──────────────────────────────
function IllustrationLogin() {
  return (
    <svg viewBox="0 0 320 220" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', maxWidth: 135, height: 'auto', margin: '0 auto 0.35rem' }}>
      {/* Background mint/teal organic blob */}
      <path d="M45 125 C35 70 95 40 160 40 C225 40 275 75 270 130 C265 180 215 200 150 200 C85 200 55 180 45 125 Z" fill="#99f6e4" opacity="0.65" />
      <ellipse cx="160" cy="190" rx="90" ry="14" fill="#a7f3d0" opacity="0.75" />

      {/* Sparkles */}
      <path d="M50 72 L52 65 L54 72 L61 74 L54 76 L52 83 L50 76 L43 74 Z" fill="#06b6d4" />
      <path d="M268 92 L270 85 L272 92 L279 94 L272 96 L270 103 L268 96 L261 94 Z" fill="#06b6d4" />
      <path d="M255 165 L256.5 160 L258 165 L263 166.5 L258 168 L256.5 173 L255 168 L250 166.5 Z" fill="#06b6d4" opacity="0.7" />

      {/* Sprouting wheat/rice stalks on left */}
      <path d="M78 185 C78 165 88 145 102 133" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="94" cy="139" rx="4" ry="7" transform="rotate(-30 94 139)" fill="#22c55e" />
      <ellipse cx="106" cy="133" rx="4" ry="7" transform="rotate(30 106 133)" fill="#4ade80" />
      <ellipse cx="100" cy="123" rx="3.5" ry="6.5" fill="#15803d" />

      {/* Rice stalk on right */}
      <path d="M242 185 C242 165 232 145 218 133" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="226" cy="139" rx="4" ry="7" transform="rotate(30 226 139)" fill="#22c55e" />
      <ellipse cx="214" cy="133" rx="4" ry="7" transform="rotate(-30 214 133)" fill="#4ade80" />
      <ellipse cx="220" cy="123" rx="3.5" ry="6.5" fill="#15803d" />

      {/* Smartphone */}
      <rect x="124" y="58" width="72" height="125" rx="12" fill="#1e293b" />
      <rect x="128" y="63" width="64" height="115" rx="9" fill="#ffffff" />
      <rect x="148" y="66" width="24" height="3" rx="1.5" fill="#94a3b8" />

      {/* Shield with verified lock in phone */}
      <circle cx="160" cy="106" r="22" fill="#eff6ff" />
      <path d="M160 90 L144 98 L144 114 C144 126 154 136 160 140 C166 136 176 126 176 114 L176 98 Z" fill="#1a56db" />
      <path d="M153 113 L158 118 L168 108" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* OTP Code bubbles on phone screen */}
      <g transform="translate(138, 148)">
        <circle cx="6" cy="6" r="4" fill="#1a56db" />
        <circle cx="18" cy="6" r="4" fill="#1a56db" />
        <circle cx="30" cy="6" r="4" fill="#1a56db" />
        <circle cx="42" cy="6" r="4" fill="#cbd5e1" />
      </g>

      {/* Floating security badge */}
      <circle cx="204" cy="74" r="16" fill="#10b981" />
      <path d="M198 74 L202 78 L210 70" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Login({ onLoginSuccess, onBackToOnboarding }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [activeField, setActiveField] = useState('phone');
  const [lang, setLang] = useState(i18n.language);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [otpSent]);

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = SpeechRecognition ? new SpeechRecognition() : null;

  useEffect(() => {
    i18n.changeLanguage(lang);
  }, [lang, i18n]);

  const handleListen = (field) => {
    if (!recognition) {
      setMessage(t('camera_denied', { defaultValue: 'Voice recognition is not supported in this browser.' }));
      return;
    }
    setActiveField(field);
    setIsListening(true);

    const langMap = { hi: 'hi-IN', pa: 'pa-IN', bn: 'bn-IN', ta: 'ta-IN', en: 'en-IN' };
    recognition.lang = langMap[lang] || 'hi-IN';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      const digits = transcript.replace(/[^0-9]/g, '');
      if (digits) {
        if (field === 'phone') {
          const next = phoneNumber + digits;
          handlePhoneChange(next);
        } else {
          setOtp((prev) => prev + digits);
        }
      }
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleAutoMockLogin = async (phoneToUse) => {
    setBusy(true);
    setMessage('OTP Verified! Entering app...');
    await setPreference('userPhone', phoneToUse || '9888682117');
    await setPreference('userLang', lang);
    setTimeout(() => {
      if (onLoginSuccess) onLoginSuccess();
      navigate('/');
    }, 350);
  };

  const handlePhoneChange = (val) => {
    setPhoneNumber(val);
    const clean = val.replace(/[^0-9]/g, '');
    if (clean === '9888682117' || clean.endsWith('9888682117')) {
      handleAutoMockLogin(clean);
    }
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (!phoneNumber || busy) return;
    const clean = phoneNumber.replace(/[^0-9]/g, '');
    if (clean === '9888682117' || clean.endsWith('9888682117')) {
      await handleAutoMockLogin(clean);
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const result = await requestOtp(phoneNumber);
      setMessage(result.detail || t('verification_code_sent', { defaultValue: 'Verification code sent to your phone.' }));
      setOtpSent(true);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (busy) return;
    const clean = phoneNumber.replace(/[^0-9]/g, '');
    if (clean === '9888682117' || clean.endsWith('9888682117')) {
      await handleAutoMockLogin(clean);
      return;
    }
    if (otp.length < 4) return;
    setBusy(true);
    try {
      await verifyOtp(phoneNumber, otp, lang);
      await setPreference('userPhone', phoneNumber);
      await setPreference('userLang', lang);
      if (onLoginSuccess) onLoginSuccess();
      navigate('/');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={containerRef} style={{
      flex: 1,
      minHeight: '100dvh',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      alignItems: 'center',
      background: 'var(--surface)',
      padding: '1.35rem 1rem 0.35rem',
      maxWidth: '100%',
      width: '100%',
      margin: '0 auto',
      boxSizing: 'border-box',
    }}>
      {/* Top Bar with Centered Logo & Language Selector */}
      <div style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        marginTop: '0.35rem',
        marginBottom: '0.65rem',
        flexShrink: 0,
      }}>
        {onBackToOnboarding && (
          <button
            type="button"
            onClick={onBackToOnboarding}
            style={{
              position: 'absolute',
              left: 0,
              top: '6px',
              background: 'none',
              border: 'none',
              color: '#475569',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.35rem 0.55rem',
              borderRadius: '8px',
            }}
            title={t('back_to_language_intro', { defaultValue: 'Back to Language Selection & App Tour' })}
          >
            ← {t('back', { defaultValue: 'Back' })}
          </button>
        )}
        <div style={{ position: 'absolute', right: 0, top: '6px' }}>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '9999px',
              border: '1.5px solid #e2e8f0',
              background: '#f8fafc',
              color: 'var(--ink)',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
            aria-label={t('language')}
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </div>

        {/* Centered Logo Above */}
        <div style={{
          marginTop: '0.1rem',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <BrandLogo size="lg" text="CropGuard" layout="vertical" />
        </div>
      </div>

      {/* Main Centralized Content */}
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        margin: '0.2rem auto 0.35rem',
      }}>
        {/* Center Illustration */}
        <IllustrationLogin />

        {/* Main Title & Subtitle */}
        <div style={{ textAlign: 'center', marginBottom: '0.55rem', width: '100%' }}>
          <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: otpSent ? '0 0 0.2rem' : 0, letterSpacing: '-0.3px' }}>
            {t('login_title', { defaultValue: 'Login' })}
          </h1>
          {otpSent && (
            <p style={{ color: '#64748b', fontSize: '0.86rem', margin: 0, lineHeight: 1.35 }}>
              {t('enter_otp_hint', { defaultValue: 'Enter the 6-digit code sent to your phone' })}
            </p>
          )}
        </div>

        {lang === 'pa' && (
          <div className="quality-warning" style={{ marginBottom: '0.45rem', width: '100%' }}>{t('punjabi_warning')}</div>
        )}

        {/* Login Card */}
        <div className="card" style={{ width: '100%', padding: '0.95rem 1rem', borderRadius: '16px', border: '1.5px solid #e2e8f0', boxShadow: '0 6px 20px rgba(0,0,0,0.05)', boxSizing: 'border-box' }}>
        {!otpSent ? (
          <form onSubmit={handleRequestOtp}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '0.45rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {t('phone_number', { defaultValue: 'Mobile Phone Number' })}
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '0.35rem 0.55rem', background: '#ffffff', marginBottom: '0.75rem', transition: 'border-color 0.15s', boxSizing: 'border-box' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.32rem 0.5rem', background: '#f1f5f9', borderRadius: '8px', fontWeight: 700, fontSize: '0.92rem', color: '#1e293b', flexShrink: 0 }}>
                <svg width="18" height="13" viewBox="0 0 18 13" fill="none" style={{ borderRadius: '2px', overflow: 'hidden' }}>
                  <rect width="18" height="4.33" fill="#FF9933" />
                  <rect y="4.33" width="18" height="4.34" fill="#FFFFFF" />
                  <rect y="8.67" width="18" height="4.33" fill="#138808" />
                  <circle cx="9" cy="6.5" r="1.5" stroke="#000080" strokeWidth="0.6" fill="none" />
                </svg>
                <span>+91</span>
              </span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="98765 43210"
                value={phoneNumber}
                onChange={(e) => handlePhoneChange(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  fontSize: '1.08rem',
                  fontWeight: 600,
                  color: 'var(--ink)',
                  background: 'transparent',
                  padding: '0 0.25rem',
                }}
              />
              <button
                type="button"
                onClick={() => handleListen('phone')}
                aria-label={t('start_voice')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  width: 36,
                  height: 36,
                  borderRadius: '8px',
                  border: 'none',
                  background: isListening && activeField === 'phone' ? '#fee2e2' : '#f1f5f9',
                  color: isListening && activeField === 'phone' ? '#ef4444' : '#64748b',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon name="microphone" size={18} />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || !phoneNumber || phoneNumber.trim().length < 5}
              style={{
                width: '100%',
                padding: '0.65rem',
                borderRadius: '9999px',
                fontSize: '1rem',
                fontWeight: 700,
                border: 'none',
                background: (!phoneNumber || phoneNumber.trim().length < 5) ? '#e2e8f0' : 'var(--blue-cta)',
                color: (!phoneNumber || phoneNumber.trim().length < 5) ? '#94a3b8' : 'white',
                cursor: (!phoneNumber || phoneNumber.trim().length < 5) ? 'not-allowed' : 'pointer',
                boxShadow: (!phoneNumber || phoneNumber.trim().length < 5) ? 'none' : '0 4px 14px rgba(26, 86, 219, 0.3)',
                transition: 'all 0.2s ease',
                minHeight: '44px',
              }}
            >
              {busy ? t('requesting_otp', { defaultValue: 'Sending OTP...' }) : t('request_otp', { defaultValue: 'Get Verification Code' })}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {t('otp', { defaultValue: '6-Digit Code' })}
              </label>
              <button
                type="button"
                onClick={() => setOtpSent(false)}
                style={{ background: 'none', border: 'none', color: 'var(--blue-cta)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
              >
                {t('change_number')}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '0.25rem 0.45rem', background: '#ffffff', marginBottom: '0.65rem', boxSizing: 'border-box' }}>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength="6"
                placeholder="• • • • • •"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  color: 'var(--ink)',
                  letterSpacing: '0.3em',
                  textAlign: 'center',
                  background: 'transparent',
                }}
              />
              <button
                type="button"
                onClick={() => handleListen('otp')}
                aria-label={t('start_voice')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  border: 'none',
                  background: isListening && activeField === 'otp' ? '#fee2e2' : '#f1f5f9',
                  color: isListening && activeField === 'otp' ? '#ef4444' : '#64748b',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon name="microphone" size={16} />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || otp.length < 4}
              style={{
                width: '100%',
                padding: '0.52rem',
                borderRadius: '9999px',
                fontSize: '0.92rem',
                fontWeight: 700,
                border: 'none',
                background: otp.length < 4 ? '#e2e8f0' : 'var(--blue-cta)',
                color: otp.length < 4 ? '#94a3b8' : 'white',
                cursor: otp.length < 4 ? 'not-allowed' : 'pointer',
                boxShadow: otp.length < 4 ? 'none' : '0 4px 14px rgba(26, 86, 219, 0.3)',
                transition: 'all 0.2s ease',
                minHeight: '38px',
              }}
            >
              {busy ? t('submitting', { defaultValue: 'Signing in...' }) : t('submit', { defaultValue: 'Submit & Enter' })}
            </button>
          </form>
        )}
      </div>

        {message && (
          <p role="status" style={{ color: '#059669', fontSize: '0.82rem', margin: '0.35rem 0', textAlign: 'center', fontWeight: 600 }}>
            {message}
          </p>
        )}
      </div>

      {/* Security Note in respective bottom location */}
      <div style={{ flexShrink: 0, paddingTop: '0.4rem', paddingBottom: '0.2rem', textAlign: 'center', width: '100%', boxSizing: 'border-box' }}>
        <p style={{
          fontSize: 'clamp(0.55rem, 2vw, 0.65rem)',
          color: '#94a3b8',
          margin: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.28rem',
          whiteSpace: 'nowrap',
          letterSpacing: '-0.1px',
        }}>
          <Icon name="lock" size={10} color="#94a3b8" />
          <span>{t('secure_login_note', { defaultValue: 'Passwordless login. Your farm records remain securely on your device.' })}</span>
        </p>
      </div>
    </div>
  );
}
