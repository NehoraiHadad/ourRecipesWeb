import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RecipeImageField from '@/components/recipe/RecipeImageField';
import RecipeInfographic from '@/components/recipe/RecipeInfographic';
import { apiService } from '@/services/apiService';

vi.mock('@/services/apiService', () => ({ apiService: { post: vi.fn() } }));
const post = vi.mocked(apiService.post);
const original = 'https://example.org/before.jpg';
const generated = 'https://example.org/generated.png';
const busy = vi.fn();

function Field() {
  const [image, setImage] = useState<string | null>(original);
  return <RecipeImageField recipeContent="תפוחים" image={image} onChange={setImage} onBusyChange={busy} />;
}

describe('Recipe illustrations in the editor and recipe card', () => {
  beforeEach(() => { post.mockReset(); busy.mockReset(); });

  it('keeps the original image on malformed success and announces the failure', async () => {
    post.mockResolvedValue({ data: {} });
    render(<Field />);
    fireEvent.click(screen.getByRole('button', { name: /AI/ }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('img')).toHaveAttribute('src', original);
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it('lets the editor undo a generated replacement before saving', async () => {
    post.mockResolvedValue({ data: { image_url: generated } });
    render(<Field />);
    fireEvent.click(screen.getByRole('button', { name: /AI/ }));
    const undo = await screen.findByRole('button', { name: /ביטול שינוי/ });
    expect(screen.getByRole('img')).toHaveAttribute('src', generated);
    fireEvent.click(undo);
    expect(screen.getByRole('img')).toHaveAttribute('src', original);
  });

  it('keeps a downloadable card on retry error, then clears it for a different recipe', async () => {
    post.mockResolvedValueOnce({ data: { image_url: generated } }).mockRejectedValueOnce(new Error());
    const { rerender } = render(<RecipeInfographic recipeContent="מתכון א" title="א" />);
    fireEvent.click(screen.getByRole('button', { name: /צור/ }));
    const link = await screen.findByRole('link', { name: /הורדת/ });
    expect(link).toHaveAttribute('href', generated + '?download=1');
    fireEvent.click(screen.getByRole('button', { name: /חדשה/ }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(link).toBeVisible();
    rerender(<RecipeInfographic recipeContent="מתכון ב" title="ב" />);
    expect(screen.queryByRole('img')).toBeNull();
  });
});
