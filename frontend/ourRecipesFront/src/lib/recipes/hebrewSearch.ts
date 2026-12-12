type Intent = {
  query: string;
  includeTerms: string[];
  excludeTerms: string[];
  preparationTime?: number;
  difficulty?: 'easy';
};

// These are text filters. They cannot establish that food is allergen-free.
function terms(text: string) {
  // Preserve compound ingredients and common ingredients that begin with ו.
  return text.split(/\s*[,;]\s*|\s+ו(?!ניל|ופל|יסקי|ודקה|יניגרט|סאבי|רדים|יטמין|וק|ו)(?=[א-ת]{2})/)
    .map(word => word.trim()).filter(Boolean);
}

/** Conservative, local parser. Unrecognised queries go through unchanged. */
export function hebrewSearch(raw: string): Intent | null {
  let text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > 300 || /["“”]|(?:^| )או(?: |$)/.test(text)) return null;

  const intent: Intent = { query: '', includeTerms: [], excludeTerms: [] };
  const duration = /(?:^| )ו?(?:עד |תוך |ב[־-]?)(?:(\d{1,3}) ?(?:דקות|דק[׳']?)|(רבע שעה|חצי שעה|שעה|שעתיים))(?=$|[ ,.!?])/;
  const time = text.match(duration);
  if (time) {
    const named: Record<string, number> = { 'רבע שעה': 15, 'חצי שעה': 30, 'שעה': 60, 'שעתיים': 120 };
    intent.preparationTime = time[1] ? Number(time[1]) : named[time[2]];
    if (!intent.preparationTime) return null;
    text = text.replace(duration, ' ').trim();
  }

  const easy = /(?:^| )(?:קל|קלה|קלים|קלות)(?: להכנה)?(?=$|[ ,])/;
  if (easy.test(text)) {
    intent.difficulty = 'easy';
    text = text.replace(easy, ' ').trim();
  }
  const parts = text.split(/(?:^|[ ,])ו?(יש לי|עם|בלי|ללא|לא כולל|לא מכיל|מכיל)(?:[ :]+|$)/);
  if (parts.length === 1 && !intent.preparationTime && !intent.difficulty) return null;
  intent.query = parts[0].replace(/^(?:מתכונים|מתכון)(?: ל(?=\S)| |$)/, '').replace(/[,?!.\s]+$/, '').trim();
  for (let i = 1; i < parts.length; i += 2) {
    const items = terms(parts[i + 1].replace(/[?!.]+$/, ''));
    if (!items.length) return null;
    const exclude = ['בלי', 'ללא', 'לא כולל', 'לא מכיל'].includes(parts[i]);
    const target = exclude ? intent.excludeTerms : intent.includeTerms;
    for (const item of items) if (!target.includes(item)) target.push(item);
  }
  return intent;
}
