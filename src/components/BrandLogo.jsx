import Icon from './Icon';

export default function BrandLogo({ size = 'md', showText = true, layout = 'vertical', text = 'CropGuard' }) {
  if (layout === 'horizontal') {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
        <div style={{
          width: size === 'sm' ? 28 : 34,
          height: size === 'sm' ? 28 : 34,
          borderRadius: size === 'sm' ? '8px' : '10px',
          background: 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          boxShadow: '0 3px 10px rgba(22, 163, 74, 0.28)',
          flexShrink: 0
        }}>
          <Icon name="leaf" size={size === 'sm' ? 16 : 19} />
        </div>
        {showText && (
          <span style={{ fontWeight: 800, fontSize: size === 'sm' ? '1.05rem' : '1.18rem', color: 'var(--ink)', letterSpacing: '-0.02em' }}>
            {text}
          </span>
        )}
      </div>
    );
  }

  // Vertical layout (centered, used on Onboarding and Login)
  const boxDim = size === 'lg' ? 54 : (size === 'md' ? 46 : 36);
  const iconDim = size === 'lg' ? 28 : (size === 'md' ? 23 : 18);
  const radius = size === 'lg' ? '15px' : (size === 'md' ? '13px' : '10px');
  const fontSz = size === 'lg' ? '1.38rem' : (size === 'md' ? '1.2rem' : '1.02rem');

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.2rem',
      width: '100%',
      maxWidth: '100%',
      margin: '0 auto',
      textAlign: 'center',
    }}>
      <div style={{
        width: boxDim,
        height: boxDim,
        borderRadius: radius,
        background: 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#ffffff',
        boxShadow: '0 6px 18px rgba(22, 163, 74, 0.28)',
        margin: '0 auto',
        flexShrink: 0,
      }}>
        <Icon name="leaf" size={iconDim} strokeWidth={2.1} />
      </div>
      {showText && (
        <span style={{
          fontWeight: 900,
          fontSize: fontSz,
          color: 'var(--ink)',
          letterSpacing: '-0.03em',
          textAlign: 'center',
          display: 'block',
          width: '100%',
        }}>
          {text}
        </span>
      )}
    </div>
  );
}
