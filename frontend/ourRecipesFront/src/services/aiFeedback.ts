// Allow the route's own deadline to produce an actionable error, including on
// slow uploads. Text and transcription have 60s, images 120s.
export const AI_TIMEOUT = { text: 75_000, image: 135_000 };

/** Never render provider details or raw exception text from an AI request. */
export function aiErrorMessage(reason: unknown, fallback: string): string {
  const error = reason as {
    name?: string;
    status?: number;
    data?: { error?: { statusCode?: number; message?: unknown } };
  } | null;
  // Only the AI routes' sanitized JSON envelope carries server guidance.
  const detail = error?.data?.error;
  if (detail && detail.statusCode === error?.status && typeof detail.message === 'string'
      && /^[א-ת]/.test(detail.message) && detail.message.length <= 300) {
    return detail.message;
  }
  if (error?.name === 'NetworkError' || (reason instanceof TypeError && /fetch|network|load failed/i.test(reason.message))) {
    return 'לא הצלחנו להתחבר לשירות. בדקו את החיבור לרשת ונסו שוב.';
  }
  switch (error?.status) {
    case 400:
      return 'הבקשה אינה תקינה. בדקו את התוכן ואת אורכו ונסו שוב.';
    case 401:
      return 'יש להתחבר מחדש כדי להמשיך.';
    case 403:
      return 'אין לכם הרשאה לבצע את הפעולה הזו.';
    case 408:
    case 504:
      return 'זמן ההמתנה לתשובה הסתיים. אפשר לנסות שוב.';
    case 413:
      return 'הבקשה גדולה מדי. צמצמו את גודל הקובץ או את אורך הטקסט.';
    case 429:
      return 'הגעתם למגבלת הבקשות. נסו שוב מאוחר יותר.';
    case 502:
      return 'התקבלה תשובה לא תקינה משירות ה־AI. אפשר לנסות שוב.';
    case 503:
      return 'שירות ה־AI אינו זמין כרגע. נסו שוב מאוחר יותר.';
    default:
      return fallback;
  }
}
