// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createMockRequest } from '@tests/helpers/api-test-helpers';
import { generateRecipeSuggestion } from '@/lib/services/aiService';
import { POST } from '@/app/api/recipes/suggest/route';

vi.mock('@/lib/services/aiService', () => ({ generateRecipeSuggestion: vi.fn() }));

function suggest(body: unknown) {
  return POST(createMockRequest('http://localhost/api/recipes/suggest', { method: 'POST', body }));
}

describe('recipe suggestion inputs', () => {
  it.each([{ mealType: [3] }, { quickPrep: 'false' }, { ingredients: {} }, {
    additionalRequests: 'א'.repeat(2001)
  }])('rejects malformed requests without spending a call (%#)', async input => {
    expect((await suggest(input)).status).toBe(400);
    expect(generateRecipeSuggestion).not.toHaveBeenCalled();
  });

  it('normalizes meal names, preserves booleans and removes unrecognized fields', async () => {
    vi.mocked(generateRecipeSuggestion).mockResolvedValue('מרק ירקות\nמצרכים:\n2 גזרים\nהוראות הכנה:\nחותכים ומבשלים');
    const response = await suggest({
      mealType: ' ערב ', ingredients: '  גזר ', quickPrep: false, childFriendly: true, unrelated: 'drop'
    });
    expect(response.status).toBe(200);
    expect(generateRecipeSuggestion).toHaveBeenCalledWith({
      mealType: ['ערב'], ingredients: 'גזר', quickPrep: false, childFriendly: true
    });
  });
});
