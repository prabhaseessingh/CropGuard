
 // Shrinks an image so its longest side is maxSide px and returns a JPEG Blob.
export async function downscaleImage(source, maxSide = 640, quality = 0.8) {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;

  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close?.();
    throw new Error('Could not create image canvas');
  }

  context.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error('Image conversion failed')),
      'image/jpeg',
      quality
    );
  });
}