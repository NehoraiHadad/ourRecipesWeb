import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import RecipeImport from './RecipeImport';

const { addRecipe, post, convert, release } = vi.hoisted(() => ({
  addRecipe: vi.fn(), post: vi.fn(), convert: vi.fn(), release: vi.fn()
}));
vi.mock('../Modal', () => ({ default: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) => isOpen ? children : null }));
vi.mock('@/services/recipeService', () => ({ RecipeService: { addRecipe } }));
vi.mock('@/services/apiService', () => ({ apiService: { post } }));
vi.mock('./capture', async original => ({
  ...(await original<typeof import('./capture')>()), prepareCapture: convert
}));
vi.mock('./SimilarRecipes', () => ({ default: () => null }));

beforeEach(() => {
  const original = URL;
  vi.stubGlobal('URL', class extends original {
    static createObjectURL = () => 'blob:preview';
    static revokeObjectURL = release;
  });
  convert.mockResolvedValue('data:image/jpeg;base64,sample');
  post.mockResolvedValue({ data: { title: 'מרק', ingredients: ['[לא ברור] כוס מים'], instructions: ['מרתיחים'], uncertain: ['כמות המים'] } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

function selectPhoto(type = 'image/jpeg') {
  const onSaved = vi.fn();
  render(<RecipeImport disabled={false} onSaved={onSaved} />);
  fireEvent.click(screen.getByText('ייבוא מתמונה'));
  fireEvent.change(screen.getByLabelText(/צילום המתכון/), { target: { files: [new File(['bytes'], 'photo', { type })] } });
  return onSaved;
}

it('never uploads on selection and saves only the corrected text after explicit review', async () => {
  addRecipe.mockResolvedValue({ id: 5 });
  const onSaved = selectPhoto();
  expect(post).not.toHaveBeenCalled();
  expect(convert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('תמלול הצילום'));
  expect(await screen.findByText('כמות המים')).toBeTruthy();
  expect(post).toHaveBeenCalledOnce();
  const save = screen.getByText('אישור ושמירה בספר המתכונים');
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(save);
  expect(addRecipe).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/מצרכים/), { target: { value: '1/2 כוס מים' } });
  fireEvent.click(save);
  expect(addRecipe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 5 }));
  expect(addRecipe).toHaveBeenCalledWith({ newText: expect.stringContaining('1/2 כוס מים') });
  expect(release).toHaveBeenCalledWith('blob:preview');
});

it('reports invalid files locally without sending any data', () => {
  selectPhoto('image/svg+xml');
  expect(screen.getByRole('alert').textContent).toContain('JPG');
  fireEvent.click(screen.getByText('תמלול הצילום'));
  expect(post).not.toHaveBeenCalled();
});

it('keeps the corrected draft on a failed save', async () => {
  addRecipe.mockRejectedValue(new Error('network'));
  const onSaved = selectPhoto();
  fireEvent.click(screen.getByText('תמלול הצילום'));
  const input = await screen.findByLabelText(/מצרכים/);
  fireEvent.change(input, { target: { value: 'כוס מים' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('אישור ושמירה בספר המתכונים'));
  expect(await screen.findByText(/לא התקבל אישור שמירה/)).toBeTruthy();
  expect((input as HTMLTextAreaElement).value).toBe('כוס מים');
  expect(onSaved).not.toHaveBeenCalled();
});
