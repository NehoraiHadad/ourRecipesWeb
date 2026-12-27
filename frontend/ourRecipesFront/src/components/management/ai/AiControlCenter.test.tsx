import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '@/lib/ai/control/types';
import { apiService } from '@/services/apiService';
import AiControlCenter from './AiControlCenter';

vi.mock('@/services/apiService', () => ({ apiService: { get: vi.fn(), put: vi.fn(), delete: vi.fn(), post: vi.fn() } }));
const get = vi.mocked(apiService.get), post = vi.mocked(apiService.post), put = vi.mocked(apiService.put);
const dashboard: Dashboard = {
  version: 5, prices: { a: 1.5 }, overrides: {},
  models: [
    { id: 'a', label: 'Alpha', provider: 'kie', available: true },
    { id: 'b', label: 'Beta', provider: 'gemini', available: true },
    { id: 'c', label: 'Gamma', provider: 'kie', available: true },
    { id: 'd', label: 'Delta', provider: 'gemini', available: false }
  ],
  tasks: [
    { id: 'reformat', label: 'סידור', defaults: { primary: 'a', fallback: 'b' },
      primaryOptions: ['a', 'b', 'c', 'd'], fallbackOptions: ['a', 'b', 'c', 'd'] },
    { id: 'menu_agent', label: 'תפריט', defaults: { primary: 'a', fallback: 'b' },
      primaryOptions: ['a', 'b', 'c'], fallbackOptions: ['a', 'b', 'c'] }
  ],
  metrics: [
    { task: 'reformat', model: 'a', attempts: 100, successes: 99, averageMs: 250, costUsd: 0.15, trial: false },
    { task: 'reformat', model: 'b', attempts: 1, successes: 0, averageMs: 510, costUsd: null, trial: false },
    { task: 'reformat', model: 'a', attempts: 1, successes: 1, averageMs: 100, costUsd: 0.0015, trial: true }
  ]
};
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const change = (node: HTMLElement, value: string) => fireEvent.change(node, { target: { value } });
async function open() {
  render(<AiControlCenter />);
  await screen.findByText('מודלים לפי פעולה');
}
beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ data: dashboard });
});

describe('AI control center', () => {
  it('prevents duplicate or unavailable choices and saves a versioned override, then resets it', async () => {
    await open();
    const primary = screen.getByLabelText('מודל ראשי · סידור');
    const fallback = screen.getByLabelText('מודל גיבוי · סידור');
    expect(within(primary).getByRole('option', { name: /Delta/ })).toBeDisabled();
    expect(within(screen.getByLabelText('מודל גיבוי · תפריט')).queryByText(/Gamma/)).toBeNull();
    change(primary, 'b');
    expect(fallback).toHaveValue('');
    change(fallback, 'c');
    const overrides = { reformat: { primary: 'b', fallback: 'c' } };
    put.mockResolvedValueOnce({ data: { ...dashboard, version: 6, overrides } }).mockResolvedValueOnce({ data: dashboard });
    click('שמירת שינויים');
    await screen.findByText(/ההגדרות נשמרו/);
    expect(put).toHaveBeenCalledWith('/api/manage/ai', { version: 5, overrides, prices: { a: 1.5 } }, expect.anything());
    click('חזרה לברירת המחדל של סידור');
    expect(primary).toHaveValue('a');
    click('שמירת שינויים');
    await screen.findByText(/ההגדרות נשמרו/);
    expect(put.mock.calls[1][1]).toEqual({ version: 6, overrides: {}, prices: { a: 1.5 } });
  });

  it('preserves the draft on version conflict until explicit reload', async () => {
    await open();
    put.mockRejectedValueOnce({ status: 409 });
    const primary = screen.getByLabelText('מודל ראשי · סידור');
    change(primary, 'b');
    click('שמירת שינויים');
    await screen.findByText(/ההגדרות השתנו במקביל/);
    expect(primary).toHaveValue('b');
    click('ויתור על השינויים וטעינה מחדש');
    await waitFor(() => expect(primary).toHaveValue('a'));
  });

  it('sends no recipe for a connection test and compares a single shared input, allowing partial failure', async () => {
    post.mockResolvedValueOnce({ data: { results: [{ model: 'a', durationMs: 710 }] } })
      .mockResolvedValueOnce({ data: { results: [
        { model: 'a', durationMs: 780, output: 'מתכון מוכן' },
        { model: 'b', durationMs: 830, error: 'שירות עמוס' }
      ] } });
    await open();
    expect(post).not.toHaveBeenCalled();
    click('בדיקה והשוואה');
    click('בדיקת חיבור למודל א׳');
    await screen.findByText(/הבדיקה הצליחה/);
    expect(post).toHaveBeenCalledWith('/api/manage/ai/test', { models: ['a'] }, { timeout: 75000 });
    change(screen.getByLabelText('מתכון להשוואה'), '  מרק ירקות ');
    click('השוואת שני המודלים');
    await screen.findByText('מתכון מוכן');
    expect(screen.getByText(/שירות עמוס/)).toBeVisible();
    expect(screen.getByText('$0.0015')).toBeVisible();
    const quality = screen.getByLabelText('דירוג איכות אישי · KIE · Alpha');
    change(quality, '4');
    expect(quality).toHaveValue('4');
    expect(screen.queryByLabelText('דירוג איכות אישי · Google · Beta')).toBeNull();
    expect(post.mock.calls[1][1]).toEqual({ models: ['a', 'b'], text: 'מרק ירקות' });
    expect(put).not.toHaveBeenCalled();
  });

  it('keeps edits made while a paid test runs in another tab', async () => {
    let finish!: (result: unknown) => void;
    const trial = new Promise(resolve => { finish = resolve; });
    post.mockReturnValueOnce(trial);
    await open();
    click('בדיקה והשוואה');
    click('בדיקת חיבור למודל א׳');
    click('מודלים');
    const primary = screen.getByLabelText('מודל ראשי · סידור');
    change(primary, 'b');
    await act(async () => {
      finish({ data: { results: [{ model: 'a', durationMs: 100 }] } });
      await trial;
    });
    expect(get).toHaveBeenCalledTimes(2);
    expect(primary).toHaveValue('b');
    expect(screen.getByRole('button', { name: 'שמירת שינויים' })).toBeEnabled();
  });

  it('shows partial estimates separately from trials and distinguishes missing prices from zero', async () => {
    await open();
    click('שימוש ועלויות');
    expect(screen.getByText('אומדן חלקי')).toBeVisible();
    expect(screen.getByText('101')).toBeVisible();
    click('בדיקות');
    expect(screen.getByText('100%')).toBeVisible();
    change(screen.getByLabelText(/KIE · Alpha/), '');
    change(screen.getByLabelText(/Google · Beta/), '-4');
    expect(screen.getByRole('button', { name: 'שמירת שינויים' })).toBeDisabled();
    change(screen.getByLabelText(/Google · Beta/), '0');
    put.mockResolvedValueOnce({ data: dashboard });
    click('שמירת שינויים');
    await screen.findByText(/ההגדרות נשמרו/);
    expect(put.mock.calls[0][1].prices).toEqual({ b: 0 });
  });
});

describe('Model catalog', () => {
  const id = 'gemini:gemini-4-flash';
  const discovery = {
    ids: [id], checkedAt: '2026-01-01T12:00:00Z', warnings: [],
    lifecycle: { a: { status: 'scheduled', date: '2027-01-01', source: 'https://example.org', replacement: id } }
  };
  const activated = {
    ...dashboard, discovery, custom: [{ id, capability: 'recipe', verifiedAt: discovery.checkedAt }],
    models: [...dashboard.models, { id, provider: 'gemini', label: 'Flash', available: true, capabilities: ['recipe'] }],
    tasks: dashboard.tasks.map(task => task.id === 'reformat' ? { ...task, primaryOptions: [...task.primaryOptions, id] } : task)
  };

  it('highlights affected defaults and inspects alternatives without activating them before an explicit probe', async () => {
    get.mockResolvedValueOnce({ data: { ...dashboard, discovery } });
    post.mockResolvedValueOnce({ data: activated });
    await open();
    const alerts = screen.getByRole('complementary', { name: 'התראות תמיכה' });
    expect(alerts).toHaveTextContent('2027-01-01');
    expect(alerts).toHaveTextContent('סידור');
    const primary = screen.getByLabelText('מודל ראשי · סידור');
    expect(within(primary).queryByText(/Flash/)).toBeNull();
    fireEvent.click(within(alerts).getByRole('button', { name: /בחינת החלופה/ }));
    expect(screen.getByRole('searchbox')).toHaveValue(id);
    expect(post).not.toHaveBeenCalled();
    click('בדיקה בתשלום והוספת יכולת');
    await screen.findByText(/המודל זמין לבחירה/);
    expect(post).toHaveBeenCalledWith('/api/manage/ai/models', { id, capability: 'recipe' }, { timeout: 135000 });
    click('מודלים');
    expect(within(primary).getByText(/Flash/)).toBeTruthy();
    expect(primary).toHaveValue('a');
    expect(put).not.toHaveBeenCalled();
  });

  it('supports manual model IDs, validates capabilities and protects a draft when probing fails', async () => {
    await open();
    change(screen.getByLabelText('מודל ראשי · סידור'), 'b');
    click('קטלוג מודלים');
    change(screen.getByRole('searchbox'), 'https://example.org');
    expect(screen.queryByText('בדיקה בתשלום והוספת יכולת')).toBeNull();
    change(screen.getByRole('searchbox'), id);
    expect(screen.getByRole('button', { name: 'בדיקה בתשלום והוספת יכולת' })).toBeDisabled();
    click('ביטול שינויים');
    change(screen.getByLabelText('יכולת לבדיקה'), 'steps');
    post.mockRejectedValueOnce({ status: 502 });
    click('בדיקה בתשלום והוספת יכולת');
    await screen.findByRole('alert');
    expect(post.mock.calls[0][1]).toEqual({ id, capability: 'steps' });
    expect(screen.getByRole('searchbox')).toHaveValue(id);
    click('מודלים');
    expect(within(screen.getByLabelText('מודל ראשי · סידור')).queryByText(/Flash/)).toBeNull();
  });

  it('shows known and unknown support and blocks other paid actions during a recheck', async () => {
    get.mockResolvedValueOnce({ data: { ...activated, discovery: {
      ...discovery, lifecycle: { [id]: { status: 'active', source: 'https://example.org' } }
    } } });
    let finish!: (result: unknown) => void;
    const probe = new Promise(resolve => { finish = resolve; });
    post.mockReturnValueOnce(probe);
    await open();
    click('קטלוג מודלים');
    change(screen.getByRole('searchbox'), 'gemini:gemini-test');
    expect(screen.getByText('מצב התמיכה במודל אינו ידוע.')).toBeVisible();
    change(screen.getByRole('searchbox'), id);
    expect(screen.getByText(/לא פורסם מועד לסיום התמיכה/)).toBeVisible();
    click('בדיקת יכולת בתשלום');
    click('בדיקה והשוואה');
    expect(screen.getByRole('button', { name: 'בדיקת חיבור למודל א׳' })).toBeDisabled();
    await act(async () => { finish({ data: activated }); await probe; });
    expect(screen.getByRole('button', { name: 'בדיקת חיבור למודל א׳' })).toBeEnabled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('removes only a confirmed custom capability', async () => {
    get.mockResolvedValueOnce({ data: activated });
    vi.mocked(apiService.delete).mockResolvedValueOnce({ data: dashboard });
    await open();
    click('קטלוג מודלים');
    click('הסרת יכולת');
    expect(apiService.delete).not.toHaveBeenCalled();
    click('אישור הסרה');
    await screen.findByText('היכולת הוסרה.');
    expect(apiService.delete).toHaveBeenCalledWith('/api/manage/ai/models', expect.objectContaining({
      body: JSON.stringify({ id, capability: 'recipe' })
    }));
  });
});
