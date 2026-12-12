import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FeatureAnnouncementProvider } from '@/context/FeatureAnnouncementContext';
import { FeatureIndicator } from '@/components/ui/FeatureIndicator';
import { Typography } from '@/components/ui/Typography';
import { Toast } from '@/components/ui/Toast';
import { CopyBlock } from '@/components/ai-access/CopyBlock';
import { Navigation } from '@/components/layout/Navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/menus/19/shopping-list' }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.removeItem('shownFeatures');
});

describe('Shared navigation and feedback', () => {
  it('marks the active section for nested routes and hides editor tools from a guest', () => {
    render(<Navigation canEdit={false} />);
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('תפריטים');
    expect(screen.queryByText('ניהול מתכונים')).toBeNull();
  });

  it('renders heading semantics for the assistive technology outline', () => {
    render(<Typography variant="h1">מתכונים</Typography>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('מתכונים');
  });

  it('opens the real control on first use and keeps it mounted after dismissing the hint', () => {
    const open = vi.fn();
    render(<FeatureAnnouncementProvider>
      <FeatureIndicator featureId="advanced-search"><button onClick={open}>חיפוש</button></FeatureIndicator>
    </FeatureAnnouncementProvider>);
    const action = screen.getByText('חיפוש');
    fireEvent.click(action);
    expect(open).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByLabelText('סגירת הסבר'));
    expect(screen.getByText('חיפוש')).toBe(action);
    fireEvent.click(action);
    expect(open).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps an error available while its close button has focus', () => {
    vi.useFakeTimers();
    const dismiss = vi.fn();
    render(<Toast variant="error" message="שגיאה" duration={1000} onClose={dismiss} />);
    const button = screen.getByRole('button');
    fireEvent.focus(button);
    act(() => vi.advanceTimersByTime(2000));
    expect(dismiss).not.toHaveBeenCalled();
    fireEvent.blur(button);
    act(() => vi.advanceTimersByTime(1000));
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it('offers manual selection in the correct direction when clipboard access fails', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    try {
      render(<CopyBlock text="example / 123" />);
      fireEvent.click(screen.getByRole('button'));
      expect(await screen.findByText(/להעתיק ידנית/)).toBeTruthy();
      expect(screen.getByText('example / 123').dir).toBe('ltr');
      expect(window.getSelection()?.toString()).toBe('example / 123');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
