import { ApiError, BadGatewayError } from '@/lib/utils/api-errors';

/** A refusal is final. Never include provider explanations or the blocked text. */
export function contentBlocked() {
  return new ApiError(422, 'שירות ה־AI לא יכול לעבד את הבקשה. נסו לנסח בקשה שעוסקת במתכון בלבד.');
}

interface GeminiCompletion {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string }[];
}

const blockedReasons = new Set([
  'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'ESCALATION', 'PUP_LIMITED_DISABLED'
]);

/** Apply the same completion rules to Google's SDK and KIE's REST proxy.
 * Some compatible responses omit metadata. Always validate the payload too. */
export function assertGeminiComplete(response: GeminiCompletion): void {
  const reason = response.candidates?.[0]?.finishReason;
  if (response.promptFeedback?.blockReason || (reason && blockedReasons.has(reason))) throw contentBlocked();
  if (reason && reason !== 'STOP') {
    throw BadGatewayError('התשובה נקטעה לפני שהושלמה. נסו שוב עם בקשה קצרה יותר.');
  }
}
