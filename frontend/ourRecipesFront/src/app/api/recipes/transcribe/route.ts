import { NextRequest } from 'next/server';
import { authErrorResponse, requireEditPermission } from '@/lib/auth';
import { transcribeRecipe } from '@/lib/ai/gemini/transcribe';
import { MAX_TRANSCRIPT_JPEG, TRANSCRIPT_EDGE } from '@/lib/recipes/transcription';
import { ApiError, BadRequestError } from '@/lib/utils/api-errors';
import { parseBody } from '@/lib/utils/api-validation';

export const maxDuration = 60;
const prefix = 'data:image/jpeg;base64,';
const maxLength = prefix.length + 4 * Math.ceil(MAX_TRANSCRIPT_JPEG / 3);

// Read the dimensions from a baseline or progressive JPEG frame. Never
// decode a caller-supplied image into an unbounded pixel buffer on the server.
function validFrame(bytes: Buffer): boolean {
  if (bytes.length < 32 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false;
  let frame = false;
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset] !== 0xff) return false;
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length >= bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (frame || length < 11) return false;
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      if (!height || !width || Math.max(height, width) > TRANSCRIPT_EDGE) return false;
      frame = true;
    }
    if (marker === 0xda) return frame && offset + length + 4 < bytes.length;
    offset += 2 + length;
  }
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireEditPermission(request);
    if (!auth.ok) return authErrorResponse(auth);
    if (Number(request.headers.get('content-length')) > maxLength + 256) {
      throw BadRequestError('התמונה גדולה מדי. נסו לחתוך את השוליים.');
    }
    const body = await parseBody<{ image?: unknown }>(request);
    const image = body?.image;
    if (typeof image !== 'string' || !image.startsWith(prefix) || image.length > maxLength) {
      throw BadRequestError('נדרש צילום JPEG תקין.');
    }
    const data = image.slice(prefix.length);
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length > MAX_TRANSCRIPT_JPEG || bytes.toString('base64') !== data || !validFrame(bytes)) {
      throw BadRequestError('קובץ התמונה אינו תקין. בחרו צילום אחר.');
    }
    const result = await transcribeRecipe(data);
    return Response.json({ data: result }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    // Provider exceptions may contain private input, so never echo or log them.
    const status = error instanceof ApiError ? error.statusCode : 503;
    const message = error instanceof ApiError ? error.message : 'שירות התמלול אינו זמין כרגע. נסו שוב מאוחר יותר.';
    return Response.json({ error: { statusCode: status, message } }, { status });
  }
}
