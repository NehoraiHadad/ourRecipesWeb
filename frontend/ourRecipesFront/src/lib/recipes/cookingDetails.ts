import { quantityAsNumber, type StructuredIngredient } from './ingredientParser';
import { instructionText } from './instructionText';
import { scaleIngredientForDisplay } from './servingsScale';

function words(value: string): string[] {
  return value.normalize('NFKC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '')
    .toLowerCase().match(/[א-תa-z0-9]+/g) ?? [];
}

// Match whole names, allowing common Hebrew prefixes. Resolve overlaps before
// filtering unknown quantities: "שמן" must not stand in for unmeasured "שמן זית".
function references(line: string, names: string[][]): number[] {
  const tokens = words(line);
  const found = new Set<number>();
  for (let start = 0; start < tokens.length; start++) {
    const matches: number[] = [];
    let longest = 0;
    names.forEach((name, id) => {
      if (!name.length || name.length < longest) return;
      const exact = name.every((part, offset) => {
        const token = tokens[start + offset];
        if (!token) return false;
        if (token === part) return true;
        if (!/^[א-ת]{2,}$/.test(part)) return false;
        return token === 'ה' + part || (offset === 0 &&
          token.endsWith(part) && /^(?:ו?[בלמה]|ו|ו?[בלמ]ה|וה)$/.test(token.slice(0, -part.length)));
      });
      if (!exact) return;
      if (name.length > longest) matches.length = 0;
      matches.push(id);
      longest = name.length;
    });
    if (matches.length === 1) found.add(matches[0]);
    if (longest) start += longest - 1;
  }
  return Array.from(found);
}

const segmented = /(?:^|\s)(?:ו?את\s+)?(?:חצי|מחצית|רבע|שליש|חלק|שאר|יתר|יתרת|מעט|קצת|למעט|בלי|מלבד|ללא|במקום|או|בהדרגה|מנות|לחלק|מחלקים|חוץ)(?:\s|$)/;

export function quantitiesForStep(lines: string[], step: number, ingredients: StructuredIngredient[], multiplier: number) {
  const line = instructionText(lines[step]);
  if (segmented.test(line) || /\d+\s*\/\s*\d+|[¼½¾]/.test(line)) return [];
  const names = ingredients.map(item => words(item.name));
  const current = references(line, names);
  if (!current.length) return [];
  const elsewhere = new Set<number>();
  lines.forEach((other, index) => {
    if (index !== step) references(other, names).forEach(id => elsewhere.add(id));
  });
  return current.flatMap(id => {
    const ingredient = ingredients[id];
    const amount = quantityAsNumber(ingredient);
    if (elsewhere.has(id) || amount === null || amount <= 0 || segmented.test(ingredient.note ?? '')) return [];
    const { name, measure } = scaleIngredientForDisplay(ingredient, multiplier);
    return [{ name, measure }];
  });
}

type Duration = { seconds: number; label: string };

// A shortcut is offered only for one explicit duration. Keep ranges,
// recurring reminders and ambiguous multi-phase times in the text.
export function stepDuration(line: string): Duration | undefined {
  const text = instructionText(line).replace(/\s+/g, ' ');
  if (/(?:^|\s)(?:כל|מדי|בין|לפחות|כמה|מספר|לאחר|כעבור|אחרי)\s|(?:^|\s)עד\s+\d/.test(text) ||
      /\d\s*(?:[-–—־/.,:]\s*|עד\s+)\d|[½¼¾]|\d\s+ו?(?:חצי|רבע|שליש)/.test(text)) return;
  const units = text.match(/שעתיים|שעות|שעה|דקות|דקה|דק[׳']|שניות|שנייה|שניה/g);
  if (units?.length !== 1) return;
  const match = /(?:^|\s)(?:(?:לכ?|כ)[-־]?)?(\d{1,4}\s*(?:שעות|שעה|דקות|דקה|דק[׳']|שניות|שנייה|שניה)|שעתיים|(?:חצי |רבע )?שעה|דקה)(?:\s+(וחצי|ורבע))?(?=$|[.,!;:)\s])/.exec(text);
  if (!match) return;
  const [, phrase, extra] = match;
  const prefix = text.slice(0, match.index);
  if (/(?:^|\s)(?:\d+|רבע|חצי|שליש|שלושת רבעי|שני שליש|שני|לשני|לשלושת)$/.test(prefix)) return;
  // דקה may describe a thin slice rather than a minute.
  if (phrase === 'דקה' && !/(?:ל|כ|לכ)[־-]?דקה/.test(match[0]) &&
      !/(?:במשך|למשך|ממתינים|מחכים|מערבבים|מבשלים|מטגנים|מקציפים|להמתין|לטגן|לערבב|להקציף)$/.test(prefix)) return;
  const unit = phrase.includes('שע') ? 3600 : phrase.includes('דק') ? 60 : 1;
  const quantity = parseInt(phrase, 10) || (phrase.startsWith('חצי') ? .5 : phrase.startsWith('רבע') ? .25 : phrase === 'שעתיים' ? 2 : 1);
  if (/^0/.test(phrase) || (extra && unit === 1)) return;
  const seconds = unit * (quantity + (extra === 'וחצי' ? .5 : extra === 'ורבע' ? .25 : 0));
  return { seconds, label: [phrase, extra].filter(Boolean).join(' ') };
}
