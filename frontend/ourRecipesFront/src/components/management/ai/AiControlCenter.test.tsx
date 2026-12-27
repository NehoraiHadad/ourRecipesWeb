import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '@/lib/ai/control/types';
import { apiService } from '@/services/apiService';
import AiControlCenter from './AiControlCenter';

vi.mock('@/services/apiService', () => ({ apiService: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }));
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
