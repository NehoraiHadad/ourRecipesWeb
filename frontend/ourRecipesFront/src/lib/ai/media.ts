/**
 * Copies AI-generated media (KIE result URLs) into Vercel Blob.
 *
 * KIE retains generated files for 14 days only and its temporary download
 * links expire after 20 minutes (`docs/architecture/KIE_INTEGRATION_RESEARCH.md`
 * §2, "Retention קריטי") — every result must be copied to our own storage
 * immediately, before the route returns.
 *
 * Unlike `lib/images/blob.ts` / `lib/images/upload.ts` (best-effort, resolve
 * to `null`), this throws on failure: callers here are AI-generation flows
 * that must decide their own fallback (e.g. degrade to direct Gemini).
 */
import { remainingMs } from './imageDeadline';
import { put } from '@vercel/blob';
import { logger } from '@/lib/logger';

const log = logger.child({ context: 'ai/media' });

/**
 * Sanity cap, deliberately above `lib/images/upload.ts`'s 8MiB: a 2K
 * GPT Image 2 PNG (the infographic task) measures ~10MB, and rejecting it
 * here fails the whole generation after the credits were already spent.
 */
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;

/** HTTP timeout for fetching the source (KIE-hosted) image. */
const FETCH_TIMEOUT_MS = 30_000;

/**
 * Fetches a KIE result URL and stores it in Vercel Blob.
 *
 * @param url     Public, temporary result URL returned by `pollTaskResult`.
 * @param keyHint Stable name fragment for the blob path (e.g. recipe id).
 * @returns The permanent public Blob URL.
 * @throws If the fetch fails, the image is empty/oversized, or the Blob upload fails.
 */
export async function storeGeneratedImage(url: string, keyHint: string, deadline?: number): Promise<string> {
  const timeout = deadline ? Math.min(FETCH_TIMEOUT_MS, remainingMs(deadline, 8_000)) : FETCH_TIMEOUT_MS;
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) {
    throw new Error(`Failed to fetch generated image: HTTP ${response.status}`);
  }

  // Check the actual bytes as well as Content-Length. A chunked response
  // can omit the header and a compressed response may decompress above it.
  if (!response.body) throw new Error('Generated image is empty');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
      throw new Error('Generated image exceeds the size limit');
    }
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) throw new Error('Generated image exceeds the size limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return storeGeneratedBytes(Buffer.concat(chunks, size), keyHint, deadline);
}

// Both providers can return PNG bytes. A .jpg suffix and image/jpeg header
// break consumers that rely on content type rather than sniffing the data.
function generatedExtension(bytes: Buffer): 'jpg' | 'png' | 'webp' {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new Error('Unsupported generated image format');
}

export async function storeGeneratedBytes(buffer: Buffer, keyHint: string, deadline?: number): Promise<string> {
  if (!buffer.length) throw new Error('Generated image is empty');
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('Generated image exceeds the size limit');
  const extension = generatedExtension(buffer);
  const blob = await put(`recipes/${keyHint}.${extension}`, buffer, {
    access: 'public',
    abortSignal: AbortSignal.timeout(deadline ? remainingMs(deadline) : FETCH_TIMEOUT_MS),
    addRandomSuffix: true,
    contentType: extension === 'jpg' ? 'image/jpeg' : `image/${extension}`
  });

  log.info({ keyHint, bytes: buffer.length }, 'Generated image stored in Blob');
  return blob.url;
}
