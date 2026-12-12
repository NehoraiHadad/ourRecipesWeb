'use client';

import { useEffect, useRef, useState } from 'react';

export function CopyBlock({ label, text }: { label?: string; text: string }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const code = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus('ready'), 2500);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      code.current?.focus();
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
      setStatus('manual');
    }
  }

  return (
    <div className="my-3 rounded-xl overflow-hidden bg-secondary-900 text-white">
      <div className="flex items-center justify-between gap-3 bg-secondary-800 px-3 py-1 text-sm">
        <span role="status">{status === 'manual' ? 'יש להעתיק ידנית את הטקסט המסומן' :
          status === 'copied' ? 'הועתק ללוח' : label || 'הגדרות חיבור'}</span>
        <button type="button" onClick={copy}
          className="min-h-11 px-3 rounded-lg font-medium text-primary-100 hover:bg-secondary-700 focus-visible:ring-2">
          {status === 'copied' ? '✓ הועתק' : 'העתקה'}
        </button>
      </div>
      <pre tabIndex={0} dir="ltr" ref={code}
        className="p-4 text-left text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] select-all">{text}</pre>
    </div>
  );
}
