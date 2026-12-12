import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * The Search screen after the Wave 2.A cutover: it talks to the local
 * `/api/...` routes through `apiService` (no external base URL, no direct
 * `fetch`), so these tests assert on the endpoint each service hits and on the
 * `{ [telegram_id]: SerializedRecipe }` map the component hands back to its parent.
 */
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() })
}));

// The mocked hooks must return *stable* objects: Search memoizes callbacks on
// `addNotification`, so a fresh identity per render would loop forever.
vi.mock('@/context/NotificationContext', () => {
  const value = { addNotification: vi.fn() };
  return { useNotification: () => value };
});

vi.mock('@/context/FontContext', () => {
  const value = { currentFont: 'default', setFont: vi.fn(), fonts: [] };
  return { useFont: () => value };
});

vi.mock('@/components/ui/FeatureIndicator', () => ({
  FeatureIndicator: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));

vi.mock('@/services/apiService', () => ({
  apiService: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn()
  }
}));

import Search from '../components/Search';
import Recipes from '../components/Recipes';
import { FavoritesProvider } from '../contexts/FavoritesContext';

vi.mock('@/context/AuthContext', () => ({
  useAuthContext: () => ({ authState: { user: { id: 'recipe-card-test' } } })
}));
import { apiService } from '@/services/apiService';

const getMock = vi.mocked(apiService.get);

/** `GET /api/recipes/search` answers the shared `SerializedRecipe` (Stage C). */
const SEARCH_ROW = {
  id: 7,
  telegram_id: 4242,
  title: 'עוגת שוקולד',
  raw_content: 'כותרת: עוגת שוקולד\nרשימת מצרכים:\n-קמח',
  categories: ['קינוחים', 'עוגות'],
  ingredients: [{ name: 'קמח' }],
  instructions: null,
  difficulty: 'easy',
  preparation_time: 30,
  cooking_time: null,
  servings: null,
  image_url: null,
  is_parsed: true,
  parse_errors: [],
  status: 'ACTIVE',
  is_verified: false,
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: null
};

function mockEndpoints() {
  getMock.mockImplementation((endpoint: string) => {
    if (endpoint.startsWith('/api/categories')) {
      return Promise.resolve({ data: ['קינוחים', 'עוגות'] }) as any;
    }
    if (endpoint.startsWith('/api/recipes/search/suggestions')) {
      return Promise.resolve({ data: ['עוגת שוקולד'] }) as any;
    }
    if (endpoint.startsWith('/api/recipes/search')) {
      return Promise.resolve({
        data: [SEARCH_ROW],
        pagination: { page: 1, pageSize: 20, totalPages: 1, totalItems: 1 }
      }) as any;
    }
    return Promise.resolve({ data: [] }) as any;
  });
}

function calledEndpoints(): string[] {
  return getMock.mock.calls.map((call) => String(call[0]));
}

describe('Search Component', () => {
  const mockOnSearch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockEndpoints();
  });

  it('loads the category list from /api/categories', async () => {
    render(<Search onSearch={mockOnSearch} />);

    await waitFor(() => {
      expect(calledEndpoints()).toContain('/api/categories');
    });

    await waitFor(() => {
      expect(screen.getByText('קינוחים')).toBeInTheDocument();
    });
  });

  it('requests suggestions from /api/recipes/search/suggestions while typing', async () => {
    render(<Search onSearch={mockOnSearch} />);

    await userEvent.type(screen.getByPlaceholderText('חיפוש...'), 'עוגה');

    await waitFor(() => {
      expect(
        calledEndpoints().some((endpoint) =>
          endpoint.startsWith(`/api/recipes/search/suggestions?query=${encodeURIComponent('עוגה')}`)
        )
      ).toBe(true);
    });
  });

  it('preserves results on failure and retries the search on demand', async () => {
    render(<Search onSearch={mockOnSearch} />);
    await waitFor(() => expect(getMock).toHaveBeenCalled());
    getMock.mockRejectedValueOnce(new Error('offline'));
    const submit = screen.getByRole('button', { name: 'חפש' });
    await userEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו לחפש כרגע');
    expect(mockOnSearch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'ניסיון חוזר' }));
    await waitFor(() => expect(mockOnSearch).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('searches /api/recipes/search with the typed query', async () => {
    render(<Search onSearch={mockOnSearch} />);

    await userEvent.type(screen.getByPlaceholderText('חיפוש...'), 'עוגה');
    // Submitting the form is the reliable trigger — the search button is icon-only.
    const form = document.querySelector('form[role="search"]') as HTMLFormElement;
    form.requestSubmit();

    await waitFor(() => {
      expect(
        calledEndpoints().some(
          (endpoint) =>
            endpoint === `/api/recipes/search?query=${encodeURIComponent('עוגה')}&page=1&pageSize=100`
        )
      ).toBe(true);
    });
  });

  it('passes a selected category through as the `categories` query param', async () => {
    render(<Search onSearch={mockOnSearch} />);

    await waitFor(() => expect(screen.getByText('קינוחים')).toBeInTheDocument());
    await userEvent.click(screen.getByText('קינוחים'));

    const form = document.querySelector('form[role="search"]') as HTMLFormElement;
    form.requestSubmit();

    await waitFor(() => {
      expect(
        calledEndpoints().some(
          (endpoint) =>
            endpoint === `/api/recipes/search?categories=${encodeURIComponent('קינוחים')}&page=1&pageSize=100`
        )
      ).toBe(true);
    });
  });

  it('keeps every selected category, not just the first one', async () => {
    render(<Search onSearch={mockOnSearch} />);

    await waitFor(() => expect(screen.getByText('קינוחים')).toBeInTheDocument());
    await userEvent.click(screen.getByText('קינוחים'));
    await userEvent.click(screen.getByText('עוגות'));

    const form = document.querySelector('form[role="search"]') as HTMLFormElement;
    form.requestSubmit();

    await waitFor(() => {
      expect(
        calledEndpoints().some(
          (endpoint) =>
            endpoint === `/api/recipes/search?categories=${encodeURIComponent('קינוחים,עוגות')}&page=1&pageSize=100`
        )
      ).toBe(true);
    });
  });

  it('sends the advanced filters (prep time, difficulty, include/exclude terms)', async () => {
    render(<Search onSearch={mockOnSearch} />);

    // The advanced panel is behind the icon-only sliders button.
    await userEvent.click(screen.getByLabelText('חיפוש מתקדם'));

    await userEvent.selectOptions(screen.getByLabelText('זמן הכנה:'), '30');
    await userEvent.selectOptions(screen.getByLabelText('רמת קושי:'), 'easy');
    await userEvent.type(screen.getByLabelText('חייב להכיל:'), 'שוקולד, אגוזים');
    await userEvent.type(screen.getByLabelText('לא להכיל:'), 'חמאה');

    const form = document.querySelector('form[role="search"]') as HTMLFormElement;
    form.requestSubmit();

    await waitFor(() => {
      expect(
        calledEndpoints().some((endpoint) => endpoint.startsWith('/api/recipes/search?'))
      ).toBe(true);
    });

    const searchCall = calledEndpoints()
      .filter(
        (endpoint) =>
          endpoint.startsWith('/api/recipes/search?') &&
          !endpoint.startsWith('/api/recipes/search/suggestions')
      )
      .at(-1) as string;
    const sent = new URLSearchParams(searchCall.split('?')[1]);

    expect(sent.get('maxPrepTime')).toBe('30');
    expect(sent.get('difficulty')).toBe('EASY');
    expect(sent.get('includeTerms')).toBe('שוקולד,אגוזים');
    expect(sent.get('excludeTerms')).toBe('חמאה');
  });

  it('maps the paginated response onto a telegram_id-keyed recipe map', async () => {
    render(<Search onSearch={mockOnSearch} />);

    const form = document.querySelector('form[role="search"]') as HTMLFormElement;
    form.requestSubmit();

    await waitFor(() => {
      expect(mockOnSearch).toHaveBeenCalled();
    });

    const results = mockOnSearch.mock.calls.at(-1)?.[0];
    expect(Object.keys(results)).toEqual(['4242']);
    // The search service now hands back the wire contract (`SerializedRecipe`)
    // directly — no legacy view-model mapping, structured ingredients as-is.
    expect(results['4242']).toMatchObject({
      id: 7,
      telegram_id: 4242,
      title: 'עוגת שוקולד',
      categories: ['קינוחים', 'עוגות'],
      difficulty: 'easy',
      ingredients: [{ name: 'קמח' }],
      raw_content: 'כותרת: עוגת שוקולד\nרשימת מצרכים:\n-קמח'
    });
  });

  it('shows smart search criteria and lets users search the original words instead', async () => {
    render(<Search onSearch={mockOnSearch} />);
    const query = 'מרק עם עדשים בלי חלב עד 30 דקות';
    await userEvent.type(screen.getByRole('combobox'), query + '{Enter}');
    await waitFor(() => expect(mockOnSearch).toHaveBeenCalledTimes(1));
    const lastParams = () => new URLSearchParams(calledEndpoints()
      .filter(endpoint => endpoint.startsWith('/api/recipes/search?')).at(-1)?.split('?')[1]);
    expect(lastParams().get('query')).toBe('מרק');
    expect(lastParams().get('includeTerms')).toBe('עדשים');
    expect(lastParams().get('excludeTerms')).toBe('חלב');
    expect(lastParams().get('maxPrepTime')).toBe('30');
    expect(screen.getByText(/יש לבדוק אלרגנים/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש מילולי' }));
    await waitFor(() => expect(mockOnSearch).toHaveBeenCalledTimes(2));
    expect(lastParams().get('query')).toBe(query);
    expect(lastParams().has('excludeTerms')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש חכם' }));
    expect(lastParams().get('excludeTerms')).toBe('חלב');
  });

  it('selects a suggestion from the keyboard and runs exactly one search', async () => {
    render(<Search onSearch={mockOnSearch} />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'עוגה');
    const choice = await screen.findByRole('option', { name: 'עוגת שוקולד' });
    await userEvent.keyboard('{ArrowDown}');
    expect(field).toHaveAttribute('aria-activedescendant', choice.id);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(mockOnSearch).toHaveBeenCalledTimes(1));
    expect(field).toHaveValue('עוגת שוקולד');
    expect(field).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps collapsed filters out of keyboard navigation and closes them with Escape', async () => {
    render(<Search onSearch={mockOnSearch} />);
    await screen.findByText('קינוחים');
    expect(screen.queryByRole('button', { name: 'קינוחים' })).not.toBeInTheDocument();
    const filters = screen.getByRole('button', { name: 'חיפוש מתקדם' });
    await userEvent.click(filters);
    const category = screen.getByRole('button', { name: 'קינוחים' });
    await userEvent.click(category);
    expect(category).toHaveAttribute('aria-pressed', 'true');
    await userEvent.keyboard('{Escape}');
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('combobox')).toHaveFocus();
  });
});

describe('Recipe discovery', () => {
  it('keeps the keyboard-accessible favorite button separate from opening a recipe across view modes', async () => {
    const open = vi.fn();
    const recipe = { ...SEARCH_ROW, difficulty: 'easy' as const, needs_review: false };
    localStorage.removeItem('favorite-recipes:recipe-card-test');
    localStorage.removeItem('recipeViewMode');
    render(<FavoritesProvider><Recipes recipes={[recipe]} onRecipeClick={open} /></FavoritesProvider>);
    const favorite = () => screen.getByRole('button', { name: 'מועדפים · עוגת שוקולד' });
    expect(favorite()).toHaveAttribute('aria-pressed', 'false');
    favorite().focus();
    await userEvent.keyboard('{Enter}');
    expect(favorite()).toHaveAttribute('aria-pressed', 'true');
    expect(open).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTitle('תצוגת רשימה'));
    expect(favorite()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText('עוגת שוקולד')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'עוגת שוקולד' }));
    expect(open).toHaveBeenCalledExactlyOnceWith(recipe.telegram_id);
    localStorage.removeItem('favorite-recipes:recipe-card-test');
    localStorage.removeItem('recipeViewMode');
  });
});
