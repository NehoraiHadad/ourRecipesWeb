'use client';

import { useFont } from '@/context/FontContext';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

const key = 'reading-theme';
const changed = 'recipes:reading-theme';
const isEvening = () => document.documentElement.dataset.theme === 'evening';
const daylight = () => false;

function applyTheme(evening: boolean) {
  if (evening) document.documentElement.dataset.theme = 'evening';
  else delete document.documentElement.dataset.theme;
  window.dispatchEvent(new Event(changed));
}

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
}

// Keep the page in sync even when neither preferences menu is open.
export function ReadingThemeSync() {
  useEffect(() => {
    function restore() {
      try { applyTheme(localStorage.getItem(key) === 'evening'); }
      catch { /* Storage may be unavailable in private browsing. */ }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) restore();
    }
    restore();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return null;
}

function EveningSwitch() {
  const evening = useSyncExternalStore(subscribe, isEvening, daylight);
  function toggle() {
    applyTheme(!evening);
    try { localStorage.setItem(key, evening ? 'day' : 'evening'); }
    catch { /* The in-page preference still works. */ }
  }

  return (
    <button type="button" role="switch" aria-checked={evening} onClick={toggle}
      className="flex min-h-12 w-full items-center gap-2 rounded-lg px-2 py-3 text-secondary-900 hover:bg-secondary-50">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z" />
        <path d="M16 3v5M13.5 5.5h5" strokeLinecap="round" />
      </svg>
      <span className="flex-1 text-start font-medium">מצב ערב</span>
      <span aria-hidden="true" className="evening-track" />
    </button>
  );
}

interface FontSwitcherProps {
  variant?: 'dropdown' | 'menu';
  onSelect?: () => void;
}

export function FontSwitcher({ variant = 'dropdown', onSelect }: FontSwitcherProps) {
  const { currentFont, setFont, fonts } = useFont();
  const [isOpen, setIsOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const handleFontSelect = (fontId: typeof currentFont) => {
    setFont(fontId);
    setIsOpen(false);
    onSelect?.();
  };

  if (variant === 'menu') {
    return (
      <div className="px-4 py-2">
        <EveningSwitch />
        <div className="mt-2 border-t pt-3 mb-2">
          <h3 className="text-sm font-medium text-secondary-700">סגנון כתב</h3>
        </div>
        <div className="space-y-1">
          {fonts.map((font) => (
            <button
              type="button" key={font.id}
              aria-pressed={currentFont === font.id} onClick={() => handleFontSelect(font.id)}
              className={`
                w-full text-right px-3 py-2 rounded-md text-sm
                transition-all duration-200
                ${currentFont === font.id
                  ? 'bg-primary-50 text-primary-900'
                  : 'hover:bg-secondary-50 text-secondary-700'
                }
              `}
              style={{ fontFamily: `var(--font-${font.id})` }}
            >
              <div className="text-base">{font.name}</div>
              <div className="text-xs">{font.description}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
    }} onKeyDown={event => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button
        ref={trigger} type="button" aria-label="העדפות" aria-controls={isOpen ? menuId : undefined}
        aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-2 sm:px-3 py-2 rounded-lg hover:bg-secondary-50
                  text-secondary-700 transition-colors"
      >
        <span className="hidden sm:inline">העדפות</span>
        <svg
          className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div id={menuId} className="surface-enter absolute left-0 mt-2 w-64 max-h-[70dvh] overflow-y-auto bg-white rounded-lg shadow-lg border border-secondary-200 py-2 z-50">
          <FontSwitcher variant="menu" onSelect={() => { setIsOpen(false); trigger.current?.focus(); }} />
        </div>
      )}
    </div>
  );
}
