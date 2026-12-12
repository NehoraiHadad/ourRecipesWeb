import { MAX_TRANSCRIPT_JPEG, TRANSCRIPT_EDGE } from '@/lib/recipes/transcription';

export function checkCapture(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    return 'בחרו תמונה בפורמט JPG, PNG או WebP.';
  }
  if (!file.size || file.size > 12 * 1024 * 1024) return 'בחרו קובץ תמונה עד 12 מגה־בייט.';
  return '';
}

// Decode locally, flatten transparency and strip camera metadata before uploading.
// Nothing is sent on file selection. Only the explicit transcription action calls this.
export async function prepareCapture(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height || width * height > 50000000) throw new Error('Unsupported dimensions');

  const scale = Math.min(1, TRANSCRIPT_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.91, 0.8, 0.68]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    const prefix = 'data:image/jpeg;base64,';
    if (data.startsWith(prefix) && (data.length - prefix.length) * 0.75 <= MAX_TRANSCRIPT_JPEG) return data;
  }
  throw new Error('Unsupported image');
}
