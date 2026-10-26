import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setPreference, getPreference } from '../db/indexedDB';
import { requestOtp, verifyOtp } from '../services/api';
import { SUPPORTED_LANGUAGES } from '../i18n';
import Icon from '../components/Icon';

// ── Custom Agricultural Tech Login SVG Graphic ──────────────────────────────
function IllustrationLogin() {
  return (
    <svg viewBox="0 0 320 220" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', maxWidth: 260, height: 'auto', margin: '0 auto 1rem' }}>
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

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [activeField, setActiveField] = useState('phone');
  const [lang, setLang] = useState(i18n.language);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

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
        if (field === 'phone') setPhoneNumber((prev) => prev + digits);
        else setOtp((prev) => prev + digits);
      }
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (!phoneNumber || busy) return;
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
    if (busy || otp.length < 4) return;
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

  const handleGuestContinue = async () => {
    await setPreference('userPhone', 'guest');
    await setPreference('userLang', lang);
    if (onLoginSuccess) onLoginSuccess();
    navigate('/');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)', padding: '1.5rem 1.25rem 2.5rem', maxWidth: 480, margin: '0 auto' }}>
      {/* Top Bar with Centered Logo & Language Selector */}
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.25rem' }}>
        {onBackToOnboarding && (
          <button
            type="button"
            onClick={onBackToOnboarding}
            style={{
              position: 'absolute',
              left: 0,
              top: '4px',
              background: 'none',
              border: 'none',
              color: '#475569',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.35rem 0.5rem',
              borderRadius: '8px',
            }}
            title={t('back_to_language_intro', { defaultValue: 'Back to Language Selection & App Tour' })}
          >
            ← {t('back', { defaultValue: 'Back' })}
          </button>
        )}
        <div style={{ position: 'absolute', right: 0, top: 0 }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem', marginTop: '0.25rem' }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: '15px',
            background: 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            boxShadow: '0 6px 18px rgba(22, 163, 74, 0.28)',
          }}>
            <Icon name="brand" size={28} />
          </div>
          <span style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--ink)', letterSpacing: '-0.02em' }}>CropGuard</span>
        </div>
      </div>

      {/* Center Illustration */}
      <IllustrationLogin />

      {/* Main Title & Subtitle */}
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.35rem', letterSpacing: '-0.5px' }}>
          {t('login_title', { defaultValue: 'Login' })}
        </h1>
        <p style={{ color: '#64748b', fontSize: '0.92rem', margin: 0, lineHeight: 1.45 }}>
          {otpSent
            ? t('enter_otp_hint', { defaultValue: 'Enter the 6-digit code sent to your phone' })
            : t('login_phone_subtitle', { defaultValue: 'Enter your mobile number to access diagnosis and field risks' })}
        </p>
      </div>

      {lang === 'pa' && (
        <div className="quality-warning" style={{ marginBottom: '1rem' }}>{t('punjabi_warning')}</div>
      )}

      {/* Login Card */}
      <div className="card" style={{ padding: '1.25rem', borderRadius: '16px', border: '1.5px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.04)' }}>
        {!otpSent ? (
          <form onSubmit={handleRequestOtp}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {t('phone_number', { defaultValue: 'Mobile Phone Number' })}
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '0.35rem 0.5rem', background: '#ffffff', marginBottom: '1rem', transition: 'border-color 0.15s' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.55rem', background: '#f1f5f9', borderRadius: '8px', fontWeight: 700, fontSize: '0.95rem', color: '#1e293b' }}>
                🇮🇳 +91
              </span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="98765 43210"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  color: 'var(--ink)',
                  background: 'transparent',
                }}
              />
              <button
                type="button"
                className="btn-icon"
                onClick={() => handleListen('phone')}
                aria-label={t('start_voice')}
                style={{
                  background: isListening && activeField === 'phone' ? '#fee2e2' : '#f8fafc',
                  color: isListening && activeField === 'phone' ? '#ef4444' : '#64748b',
                  borderRadius: '10px',
                  width: 38,
                  height: 38,
                }}
              >
                <Icon name="microphone" size={19} />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || !phoneNumber || phoneNumber.trim().length < 5}
              style={{
                width: '100%',
                padding: '0.9rem',
                borderRadius: '9999px',
                fontSize: '1.05rem',
                fontWeight: 700,
                border: 'none',
                background: (!phoneNumber || phoneNumber.trim().length < 5) ? '#e2e8f0' : 'var(--blue-cta)',
                color: (!phoneNumber || phoneNumber.trim().length < 5) ? '#94a3b8' : 'white',
                cursor: (!phoneNumber || phoneNumber.trim().length < 5) ? 'not-allowed' : 'pointer',
                boxShadow: (!phoneNumber || phoneNumber.trim().length < 5) ? 'none' : '0 4px 14px rgba(26, 86, 219, 0.3)',
                transition: 'all 0.2s ease',
              }}
            >
              {busy ? t('requesting_otp', { defaultValue: 'Sending OTP...' }) : t('request_otp', { defaultValue: 'Get Verification Code' })}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {t('otp', { defaultValue: '6-Digit Code' })}
              </label>
              <button
                type="button"
                onClick={() => setOtpSent(false)}
                style={{ background: 'none', border: 'none', color: 'var(--blue-cta)', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
              >
                Change number
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '0.35rem 0.65rem', background: '#ffffff', marginBottom: '1rem' }}>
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
                  border: 'none',
                  outline: 'none',
                  fontSize: '1.35rem',
                  fontWeight: 700,
                  color: 'var(--ink)',
                  letterSpacing: '0.35em',
                  textAlign: 'center',
                  background: 'transparent',
                }}
              />
              <button
                type="button"
                className="btn-icon"
                onClick={() => handleListen('otp')}
                aria-label={t('start_voice')}
                style={{
                  background: isListening && activeField === 'otp' ? '#fee2e2' : '#f8fafc',
                  color: isListening && activeField === 'otp' ? '#ef4444' : '#64748b',
                  borderRadius: '10px',
                  width: 38,
                  height: 38,
                }}
              >
                <Icon name="microphone" size={19} />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || otp.length < 4}
              style={{
                width: '100%',
                padding: '0.9rem',
                borderRadius: '9999px',
                fontSize: '1.05rem',
                fontWeight: 700,
                border: 'none',
                background: otp.length < 4 ? '#e2e8f0' : 'var(--blue-cta)',
                color: otp.length < 4 ? '#94a3b8' : 'white',
                cursor: otp.length < 4 ? 'not-allowed' : 'pointer',
                boxShadow: otp.length < 4 ? 'none' : '0 4px 14px rgba(26, 86, 219, 0.3)',
                transition: 'all 0.2s ease',
              }}
            >
              {busy ? t('submitting', { defaultValue: 'Verifying...' }) : t('submit', { defaultValue: 'Verify & Enter' })}
            </button>
          </form>
        )}
      </div>

      {message && (
        <p role="status" style={{ color: '#059669', fontSize: '0.88rem', margin: '0.75rem 0', textAlign: 'center', fontWeight: 600 }}>
          {message}
        </p>
      )}

      {/* Skip / Continue as Guest button */}
      <div style={{ marginTop: 'auto', paddingTop: '1.5rem', textAlign: 'center' }}>
        <button
          type="button"
          onClick={handleGuestContinue}
          style={{
            background: 'none',
            border: 'none',
            color: '#64748b',
            fontSize: '0.98rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
          }}
        >
          {t('skip_for_now', { defaultValue: 'Skip for now & explore as Guest →' })}
        </button>

        <p style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.65rem' }}>
          🔒 {t('secure_login_note', { defaultValue: 'Passwordless login. Your farm records remain securely on your device.' })}
        </p>
      </div>
    </div>
  );
}
