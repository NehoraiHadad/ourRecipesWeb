import styles from './Menu.module.css';
import type { Dispatch, SetStateAction } from 'react';
import type { DietaryType } from '@/types';
import { Input } from '@/components/ui/Input';

interface Props {
  name: string;
  setName(value: string): void;
  description: string;
  setDescription(value: string): void;
  eventType: string;
  setEventType(value: string): void;
  servings: number;
  setServings(value: number): void;
  dietaryType: DietaryType | '';
  setDietaryType(value: DietaryType | ''): void;
  mealTypes: string[];
  setMealTypes: Dispatch<SetStateAction<string[]>>;
  specialRequests: string;
  setSpecialRequests(value: string): void;
  busy: boolean;
  locked: boolean;
}

export default function MenuPreferences({
  name, setName, description, setDescription, eventType, setEventType,
  servings, setServings, dietaryType, setDietaryType, mealTypes, setMealTypes,
  specialRequests, setSpecialRequests, busy, locked
}: Props) {
  // Predefined options
  const eventTypes = [
    'שבת',
    'חג',
    'ארוחה משפחתית',
    'אירוע מיוחד',
    'יום הולדת',
    'אחר'
  ];

  const mealTypeOptions = [
    'ארוחת ערב שבת',
    'ארוחת בוקר שבת',
    'ארוחת צהריים שבת',
    'סעודה שלישית',
    'ארוחת בוקר',
    'ארוחת צהריים',
    'ארוחת ערב',
    'קידוש',
  ];

  const dietaryTypes: { value: DietaryType; label: string }[] = [
    { value: 'meat', label: 'בשרי' },
    { value: 'dairy', label: 'חלבי' },
    { value: 'pareve', label: 'פרווה' },
  ];

  const handleMealTypeToggle = (meal: string) => {
    setMealTypes((prev) =>
      prev.includes(meal)
        ? prev.filter((m) => m !== meal)
        : [...prev, meal]
    );
  };

  return (
    <>
      {/* Menu name */}
      <div>
        <label htmlFor="menu-name" className="block text-sm font-medium mb-2 text-secondary-700">
          שם התפריט *
        </label>
        <Input
          type="text"
          id="menu-name" required maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="לדוגמה: תפריט שבת משפחתי"
          disabled={busy}
          className="w-full min-h-11 text-base"
        />
      </div>

      <div className={locked ? 'hidden' : 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3'}>
      {/* Event type */}
      <div>
        <label htmlFor="menu-eventType" className="block text-sm font-medium mb-2 text-secondary-700">
          סוג אירוע
        </label>
        <select
          id="menu-eventType"
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          disabled={busy || locked}
          className="w-full p-2 border border-secondary-200 rounded-lg
                   bg-white text-secondary-900
                   focus:ring-2 focus:ring-primary-900 motion-safe:transition-colors"
        >
          {eventTypes.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>

      {/* Servings */}
      <div>
        <label htmlFor="menu-servings" className="block text-sm font-medium mb-2 text-secondary-700">
          מספר סועדים
        </label>
        <Input
          type="number"
          min="1"
          max="50"
          id="menu-servings" required inputMode="numeric"
          aria-describedby={!Number.isInteger(servings) || servings < 1 || servings > 50 ? 'servings-error' : undefined}
          value={servings || ''}
          onChange={(e) => setServings(Number(e.target.value))}
          disabled={busy || locked}
          className="w-full min-h-11 text-base"
        />
      </div>

      </div>
      {!locked && (!Number.isInteger(servings) || servings < 1 || servings > 50) && (
        <p role="alert" id="servings-error" className="text-sm text-red-700">מספר הסועדים חייב להיות מספר שלם בין 1 ל־50.</p>
      )}
      <fieldset hidden={locked}>
        <legend className="text-sm font-medium mb-2 text-secondary-700">סוג כשרות</legend>
        <div className="grid grid-cols-4 gap-1.5">
          {[{ value: '' as const, label: 'כללי' }, ...dietaryTypes].map(type => (
            <button key={type.value} type="button" aria-pressed={dietaryType === type.value}
              onClick={() => setDietaryType(type.value)} className={styles.choice} disabled={busy || locked}>
              {type.label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset hidden={locked}>
        <legend className="text-sm font-medium mb-2 text-secondary-700">אילו ארוחות לתכנן? *</legend>
        <div className="grid grid-cols-2 gap-2">
          {mealTypeOptions.map(meal => (
            <button key={meal} type="button" aria-pressed={mealTypes.includes(meal)}
              onClick={() => handleMealTypeToggle(meal)} className={`${styles.choice} text-sm`} disabled={busy || locked}>
              {mealTypes.includes(meal) && <span aria-hidden="true">✓ </span>}
              {meal}
            </button>
          ))}
        </div>
        <p className="text-sm text-secondary-700 mt-2" role="status">
          {!mealTypes.length ? 'יש לבחור לפחות ארוחה אחת' : mealTypes.length === 1 ? 'נבחרה ארוחה אחת' : `נבחרו ${mealTypes.length} ארוחות`}
        </p>
      </fieldset>

      {/* Special requests */}
      <div hidden={locked}>
        <label htmlFor="menu-specialRequests" className="block text-sm font-medium mb-2 text-secondary-700">
          דרישות מיוחדות (אופציונלי)
        </label>
        <textarea
          id="menu-specialRequests"
          value={specialRequests}
          onChange={(e) => setSpecialRequests(e.target.value)}
          placeholder="למשל: מנות שאפשר להכין יום מראש"
          disabled={busy || locked}
          rows={2}
          className="w-full p-2 border border-secondary-200 rounded-lg
                   bg-white text-secondary-900
                   focus:ring-2 focus:ring-primary-900 resize-y"
        />
      </div>

      {/* Description */}
      <div>
        <label htmlFor="menu-description" className="block text-sm font-medium mb-2 text-secondary-700">
          תיאור (אופציונלי)
        </label>
        <textarea
          id="menu-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="תיאור כללי של התפריט..."
          disabled={busy}
          rows={2}
          className="w-full p-2 border border-secondary-200 rounded-lg
                   bg-white text-secondary-900
                   focus:ring-2 focus:ring-primary-900 resize-y"
        />
      </div>

      <p className="text-sm text-secondary-800 rounded-xl p-3 bg-secondary-50">
        {eventType} · {servings} סועדים · {dietaryTypes.find(type => type.value === dietaryType)?.label ?? 'כללי'} · {mealTypes.join(', ')}
      </p>
    </>
  );
}
