import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { quantitiesForStep, stepDuration } from '@/lib/recipes/cookingDetails';
import { panMultiplier, convertMeasure } from '@/lib/recipes/kitchenTools';
import ServingsMultiplier from '@/components/recipe/ServingsMultiplier';
import CookingSteps from '@/components/recipe/CookingSteps';

const mock = vi.hoisted(() => ({
  addTimer: vi.fn().mockResolvedValue('new'), getRecipeTimers: vi.fn().mockReturnValue([]), isReady: true
}));
vi.mock('@/context/TimerContext', () => ({useTimer: () => mock}));

describe('local step context', () => {
  const ingredients = [
    {name: 'שמן', quantity: 6}, {name: 'שמן זית', quantity: '1/2', unit: 'כוס'},
    {name: 'קמח', quantity: 100, unit: 'גרם'}, {name: 'מלח', quantity: 'לפי הטעם'}
  ];
  it('prefers whole compound names, scales known quantities, and avoids partial mentions', () => {
    expect(quantitiesForStep(['הוסיפו את שמן הזית והקמח ומלח'], 0, ingredients, 2)).toEqual([
      {name: 'שמן זית', measure: '1 כוס'}, {name: 'קמח', measure: '200 גרם'}
    ]);
    expect(quantitiesForStep(['מוסיפים חצי מהקמח'], 0, ingredients, 1)).toEqual([]);
    expect(quantitiesForStep(['מוסיפים קמח', 'מערבבים עם קמח'], 0, ingredients, 1)).toEqual([]);
    expect(quantitiesForStep(['להוסיף שמן'], 0, [...ingredients, ingredients[0]], 1)).toEqual([]);
    expect(quantitiesForStep(['שמנים'], 0, ingredients, 1)).toEqual([]);
  });

  it.each([['1. אופים ב־170° למשך 25 דקות', 1500], ['מבשלים כשעה וחצי', 5400],
    ['מקפיאים לחצי שעה', 1800], ['מערבבים 30 שניות', 30], ['אופים כ־20 דקות', 1200]])('offers explicit timers for %s', (line, seconds) => {
    expect(stepDuration(line)?.seconds).toBe(seconds);
  });
  it.each(['פורסים לפרוסה דקה','מחממים עד 15 דקות','אופים -5 דקות','5-10 דקות','15 עד 20 דקות','מערבבים כל 2 דקות','ממתינים זמן קצר','דקה ו-15 שניות','לאפות 1.5 שעות','מניחים מספר דקות','אופים 0 דקות'])('avoids guessing a timer for %s', line => {
    expect(stepDuration(line)).toBeUndefined();
  });
  it('resumes a saved step, starts a timer through the existing provider and keeps the recipe identity', async () => {
    const onStep = vi.fn();
    const recipe = {id: 7, telegram_id: -2, title: 'בדיקה', ingredients};
    render(<CookingSteps lines={['התחלה', 'מחממים שמן זית 2 דקות']} step={1} onStep={onStep} recipe={recipe} multiplier={2} />);
    fireEvent.click(screen.getByRole('button', {name: 'המשך משלב 2'}));
    expect(screen.getByText('1 כוס')).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name: /הפעלת טיימר/}));
    expect(mock.addTimer).toHaveBeenCalledWith(expect.objectContaining({
      recipeId: '7', recipeUrl: '/recipe/-2', timeLeft: 120, stepNumber: 2
    }));
    await screen.findByRole('button', {name: /הפעלת טיימר/});
  });
});

describe('kitchen tools', () => {
  it('uses the actual area for round, rectangular and mixed shapes', () => {
    const original = {shape: 'round' as const, width: '20', length: ''};
    expect(panMultiplier(original, {...original, width: '30'})).toBe(2.25);
    expect(panMultiplier(original, {shape: 'rectangle', width: '20', length: '30'})).toBeCloseTo(6 / Math.PI);
    expect(panMultiplier(original, {shape: 'rectangle', width: '20', length: ''})).toBeUndefined();
    expect(panMultiplier({...original, width: '-2'}, original)).toBeUndefined();
  });
  it('converts within a dimension and never invents ingredient density', () => {
    expect(convertMeasure(0.5, 'cup', 'ml')).toBe(120);
    expect(convertMeasure(1, 'tbsp', 'tsp')).toBe(3);
    expect(convertMeasure(100, 'grams', 'kg')).toBe(.1);
    expect(convertMeasure(100, 'grams', 'ml')).toBeUndefined();
    expect(convertMeasure(NaN, 'cup', 'ml')).toBeUndefined();
  });
  it('applies a valid ratio on request only and blocks out-of-bounds pans', () => {
    const change = vi.fn();
    render(<ServingsMultiplier value={1} onChange={change} />);
    fireEvent.click(screen.getByText('התאמת תבנית'));
    const target = screen.getAllByLabelText('קוטר בס״מ')[1];
    fireEvent.change(target, {target: {value: '90'}});
    const apply = screen.getByRole('button', {name: 'התאמת הכמויות'});
    expect(apply).toBeDisabled();
    fireEvent.change(target, {target: {value: '36'}});
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(apply);
    expect(change).toHaveBeenCalledWith(2.25);
  });
});
