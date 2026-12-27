import { ApiError } from '@/lib/utils/api-errors';
import { contentBlocked } from '../gemini/completion';
import { KieApiError } from './client';

interface Envelope {
  code?: number;
  status?: string;
  incomplete_details?: { reason?: string };
  error?: string | { code?: number };
}

/** Both synchronous KIE surfaces can report errors inside HTTP 200.
 * Never attach provider messages, which may echo private recipe text. */
export async function requestKieText<T extends Envelope>(
  method: 'chat' | 'geminiJson', url: string, payload: object, deadlineMs?: number
): Promise<T> {
  const key = process.env.KIE_API_KEY?.trim();
  if (!key) throw new KieApiError({ method, code: 0, description: 'KIE_API_KEY is not configured' });

  const timeout = Math.min(60_000, (deadlineMs ?? Infinity) - Date.now());
  const timeoutError = () => new KieApiError({ method, code: 408, description: 'Request timed out' });
  if (timeout <= 0) throw timeoutError();
  const signal = AbortSignal.timeout(timeout);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    const body = await response.json().catch(() => null) as T | null;
    if (signal.aborted) throw timeoutError();
    if (body?.incomplete_details?.reason === 'content_filter') throw contentBlocked();
    const code = body?.code ?? (typeof body?.error === 'object' ? body.error?.code : undefined);
    if (!response.ok || !body || body.error || body.incomplete_details?.reason || (code && code !== 200) ||
        (body.status && body.status !== 'completed' && body.status !== 'success')) {
      throw new KieApiError({
        method, code: !response.ok ? response.status : typeof code === 'number' && code >= 400 ? code : 502,
        description: 'Provider rejected the request or returned an incomplete response'
      });
    }
    return body;
  } catch (error) {
    if (error instanceof KieApiError || error instanceof ApiError) throw error;
    if (signal.aborted) throw timeoutError();
    throw new KieApiError({ method, code: 502, description: 'Network request failed' });
  }
}
