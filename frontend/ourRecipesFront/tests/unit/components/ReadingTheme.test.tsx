import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FontSwitcher, ReadingThemeSync } from '@/components/FontSwitcher';
import { FontProvider } from '@/context/FontContext';

const toggle = () => screen.getByRole('switch', { name: 'מצב ערב' });
function renderPreferences() {
  return render(<FontProvider><ReadingThemeSync /><FontSwitcher variant="menu" /></FontProvider>);
}

describe('Evening reading preference', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    delete document.documentElement.dataset.theme;
  });

  it('starts in daylight, toggles in place and restores after remount', () => {
    const view = renderPreferences();
    expect(toggle()).not.toBeChecked();
    fireEvent.click(toggle());
    expect(toggle()).toBeChecked();
    expect(localStorage.getItem('reading-theme')).toBe('evening');
    view.unmount();
    delete document.documentElement.dataset.theme;
    renderPreferences();
    expect(document.documentElement.dataset.theme).toBe('evening');
    expect(toggle()).toBeChecked();
    fireEvent.click(toggle());
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem('reading-theme')).toBe('day');
  });

  it('synchronizes between tabs and handles cleared storage', () => {
    renderPreferences();
    localStorage.setItem('reading-theme', 'evening');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'reading-theme' })); });
    expect(toggle()).toBeChecked();
    localStorage.clear();
    act(() => { window.dispatchEvent(new StorageEvent('storage')); });
    expect(toggle()).not.toBeChecked();
  });

  it('works in memory when preferences cannot be stored', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    renderPreferences();
    fireEvent.click(toggle());
    expect(toggle()).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('evening');
  });

  it('keeps the desktop panel open when switching and restores focus with Escape', () => {
    render(<FontProvider><ReadingThemeSync /><FontSwitcher /></FontProvider>);
    const trigger = screen.getByRole('button', { name: 'העדפות' });
    fireEvent.click(trigger);
    toggle().focus();
    fireEvent.click(toggle());
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(toggle(), { key: 'Escape' });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
