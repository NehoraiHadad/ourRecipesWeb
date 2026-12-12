import { useState } from 'react';
import { convertMeasure, panMultiplier, units, type Pan, type Unit } from '@/lib/recipes/kitchenTools';
import { Button } from '../ui/Button';

const input = 'min-w-0 w-full px-2 py-2 bg-white rounded-lg border border-secondary-200 min-h-11 text-base';
const initial: Pan = { shape: 'round', width: '24', length: '30' };
const names = Object.keys(units) as Unit[];
const pretty = (value: number) => Number(value.toPrecision(4)).toString();

function Dimensions({label, pan, update}: {label: string; pan: Pan; update: (pan: Pan) => void}) {
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="font-medium">{label}</legend>
      <select aria-label={'צורת ' + label} value={pan.shape} className={input}
        onChange={e => update({...pan, shape: e.target.value as Pan['shape']})}>
        <option value="round">עגולה</option>
        <option value="rectangle">מלבנית</option>
      </select>
      <label className="block">{pan.shape === 'round' ? 'קוטר' : 'רוחב'} בס״מ
        <input type="number" dir="ltr" min="0" step="any" inputMode="decimal" className={input} value={pan.width}
          onChange={e => update({...pan, width: e.target.value})} />
      </label>
      {pan.shape === 'rectangle' && <label className="block">אורך בס״מ
        <input type="number" dir="ltr" min="0" step="any" inputMode="decimal" className={input} value={pan.length}
          onChange={e => update({...pan, length: e.target.value})} />
      </label>}
    </fieldset>
  );
}

interface Props {
  onChange: (value: number) => void;
  value: number;
  min: number;
  max: number;
}

export default function KitchenTools({onChange, value, min, max}: Props) {
  const [source, setSource] = useState(initial);
  const [target, setTarget] = useState({...initial, width: '26'});
  const [from, setFrom] = useState<Unit>('cup');
  const [to, setTo] = useState<Unit>('ml');
  const [amount, setAmount] = useState('1');
  const ratio = panMultiplier(source, target);
  const allowed = ratio !== undefined && ratio >= min && ratio <= max;
  const converted = convertMeasure(Number(amount), from, to);

  function selectUnit(unit: Unit) {
    setFrom(unit);
    if (units[unit].volume !== units[to].volume) setTo(units[unit].volume ? 'ml' : unit === 'grams' ? 'kg' : 'grams');
  }

  return (
    <div className="w-full flex flex-wrap gap-x-4 text-sm text-primary-900">
      <details className="open:w-full">
        <summary className="cursor-pointer py-2.5 min-h-10">התאמת תבנית</summary>
        <div className="space-y-2 pb-3 text-secondary-800">
          <div className="grid grid-cols-2 gap-3">
            <Dimensions label="תבנית במתכון" pan={source} update={setSource} />
            <Dimensions label="תבנית חדשה" pan={target} update={setTarget} />
          </div>
          <p role="status">{!ratio ? 'יש להזין מידות חיוביות' : !allowed ?
            'ההתאמה אפשרית רק בטווח של פי ' + min + ' עד פי ' + max :
            'לשמירה על אותו גובה, הכפילו את הכמויות המקוריות פי ' + pretty(ratio)}</p>
          <p>זמן האפייה עשוי להשתנות. בדקו את המאפה לפני סוף הזמן.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={!allowed || value === ratio}
              onClick={() => allowed && onChange(ratio)}>
              {value === ratio ? 'הכמויות הותאמו' : 'התאמת הכמויות'}
            </Button>
            {value !== 1 && <Button type="button" size="sm" variant="secondary" onClick={() => onChange(1)}>כמויות מקוריות</Button>}
          </div>
        </div>
      </details>
      <details className="open:w-full">
        <summary className="cursor-pointer py-2.5 min-h-10">המרת מידות</summary>
        <div className="space-y-2 pb-3 text-secondary-800">
          <label className="block">כמות
            <input type="number" min="0" step="any" inputMode="decimal" dir="ltr" className={input}
              value={amount} onChange={event => setAmount(event.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>מיחידה
              <select className={input} value={from} onChange={e => selectUnit(e.target.value as Unit)}>
                {names.map(unit => <option value={unit} key={unit}>{units[unit].name}</option>)}
              </select>
            </label>
            <label>ליחידה
              <select className={input} value={to} onChange={e => setTo(e.target.value as Unit)}>
                {names.filter(unit => units[unit].volume === units[from].volume)
                  .map(unit => <option value={unit} key={unit}>{units[unit].name}</option>)}
              </select>
            </label>
          </div>
          <p role="status" className="font-medium text-primary-900">
            {converted ? pretty(converted) + ' ' + units[to].name : 'יש להזין כמות חיובית'}
          </p>
          {units[from].volume && <p>כוס מדידה של 240 מ״ל, כף של 15 מ״ל וכפית של 5 מ״ל.</p>}
          <p>המרה בין נפח למשקל תלויה במצרך.</p>
        </div>
      </details>
    </div>
  );
}
