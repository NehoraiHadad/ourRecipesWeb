import { logger } from '@/lib/logger';
import { ApiError } from '@/lib/utils/api-errors';

// Provider errors can include request text, inline photos or credentials.
// Only expose messages constructed by our own input/output validators.
export function classifyAiError(error: unknown) {
  if (error instanceof ApiError) return error;
  const failure = error as { status?: unknown; code?: unknown; name?: unknown } | null;
  const status = failure?.status ?? failure?.code;
  if (status === 429) {
    return new ApiError(429, 'שירות ה־AI הגיע למגבלת הבקשות. נסו שוב בעוד כמה דקות.');
  }
  if (status === 408 || status === 504 || failure?.name === 'AbortError' ||
      failure?.name === 'TimeoutError' || failure?.name === 'KieTaskTimeoutError') {
    return new ApiError(504, 'שירות ה־AI לא ענה בזמן. נסו שוב בעוד רגע.');
  }
  // Upstream authentication errors refer to server credentials, not the family session.
  if (status === 401 || status === 403 || status === 402 || status === 'AI_KEY_MISSING' ||
      (failure?.name === 'KieApiError' && status === 0 && !process.env.KIE_API_KEY?.trim())) {
    return new ApiError(503, 'הגישה לשירות ה־AI אינה זמינה. פנו למנהל האתר לבדיקת החיבור.');
  }
  return new ApiError(503, 'שירות ה־AI אינו זמין כרגע. נסו שוב מאוחר יותר.');
}

export function aiErrorResponse(task: string, error: unknown): Response {
  const { statusCode, message } = classifyAiError(error);
  const failure = error as { status?: unknown; code?: unknown } | null;
  const code = failure?.status ?? failure?.code;
  if (statusCode >= 500 || statusCode === 429) {
    logger.warn({ task, statusCode, upstreamStatus: Number.isInteger(code) ? code : undefined }, 'AI request failed');
  }
  return Response.json({ error: { statusCode, message } }, {
    status: statusCode,
    headers: { 'Cache-Control': 'private, no-store' }
  });
}
