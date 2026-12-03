
import { useEffect, useState } from 'react';

function ScanImage({ image, alt = '', className }) {
  const [src, setSrc] = useState(
    typeof image === 'string' ? image : null
  );

  useEffect(() => {
    if (!image || typeof image === 'string') {
      setSrc(image || null);
      return;
    }

    const url = URL.createObjectURL(image);
    setSrc(url);

    return () => URL.revokeObjectURL(url);
  }, [image]);

  return src ? (
    <img className={className} src={src} alt={alt} />
  ) : null;
}

export default ScanImage;