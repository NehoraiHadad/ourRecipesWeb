import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CookingSteps from '@/components/recipe/CookingSteps';
import IngredientListView from '@/components/recipe/IngredientListView';

describe('cooking view', () => {
  it('opens a specific step, advances and finishes at the first step', () => {
    function Demo() {
      const [step, setStep] = useState(0);
      return <CookingSteps lines={['1. לערבב', '2. לאפות', '3. להגיש']} step={step} onStep={setStep} />;
    }
    render(<Demo />);
    fireEvent.click(screen.getByText('לאפות'));
    expect(screen.getByText('שלב 2 מתוך 3')).toBeVisible();
    fireEvent.click(screen.getByText('הבא'));
    expect(screen.getByText('שלב 3 מתוך 3')).toBeVisible();
    fireEvent.click(screen.getByText('סיום הבישול'));
    expect(screen.getByRole('status')).toHaveTextContent('בתיאבון');
    fireEvent.click(screen.getByText('מצב בישול לפי שלבים'));
    expect(screen.getByText('שלב 1 מתוך 3')).toBeVisible();
  });

  it('remembers checks for the recipe revision and flags unscaled quantities', () => {
    const ingredients = [{name: 'ביצים', quantity: '2-3'}];
    const list = <IngredientListView storageKey="a" ingredients={ingredients} multiplier={2} />;
    const {unmount} = render(list);
    expect(screen.getByText('(כמות מקורית)')).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name: /ביצים/}));
    unmount();
    const {rerender} = render(list);
    expect(screen.getByRole('button', {name: /ביצים/})).toHaveAttribute('aria-pressed', 'true');
    rerender(<IngredientListView storageKey="b" ingredients={ingredients} />);
    expect(screen.getByRole('button', {name: /ביצים/})).toHaveAttribute('aria-pressed', 'false');
    rerender(list);
    fireEvent.click(screen.getByText('איפוס סימונים'));
    expect(sessionStorage.getItem('a')).toBeNull();
  });
});
