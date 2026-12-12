import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface FilterPopupProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  triggerRef: React.RefObject<HTMLElement>;
}

export function FilterPopup({ isOpen, onClose, children, triggerRef }: FilterPopupProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const panel = dialog.current;
    const trigger = triggerRef.current;
    if (!isOpen || !panel || !trigger) return;
    const reposition = () => {
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(window.innerWidth - 32, 280);
      panel.style.width = width + 'px';
      panel.style.left = Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16)) + 'px';
      panel.style.maxHeight = Math.min(420, window.innerHeight - 32) + 'px';
      const height = panel.offsetHeight;
      const top = rect.bottom + height + 24 <= window.innerHeight ? rect.bottom + 8 : rect.top - height - 8;
      panel.style.top = Math.max(16, top) + 'px';
    };
    panel.setAttribute('aria-label', trigger.getAttribute('aria-label') || 'אפשרויות סינון');
    panel.showModal();
    reposition();
    panel.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('resize', reposition);
      panel.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [isOpen, triggerRef]);

  if (!isOpen) return null;
  return createPortal(
    <dialog ref={dialog} onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="surface-enter fixed m-0 overflow-y-auto overscroll-contain rounded-xl bg-white shadow-lg backdrop:bg-black/20">
      <div className="py-2">{children}</div>
    </dialog>,
    document.body
  );
}
