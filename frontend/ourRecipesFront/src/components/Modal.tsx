
import { useId, useRef, useState, useEffect } from "react";
import { useFont } from '@/context/FontContext';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string | React.ReactNode;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  showCloseButton?: boolean;
  className?: string;
  contentClassName?: string;
  footer?: React.ReactNode;
  closeOnOutsideClick?: boolean;
}

const ANIMATION_DURATION = 180;

const Modal: React.FC<ModalProps> = ({ 
  isOpen, 
  onClose, 
  children,
  title,
  description,
  size = 'md',
  showCloseButton = true,
  className,
  contentClassName,
  footer,
  closeOnOutsideClick = true,
}) => {
  const titleId = useId();
  const modalRef = useRef<HTMLDivElement>(null);
  const { currentFont } = useFont();
  const [isClosing, setIsClosing] = useState(true);
  const [isMounted, setIsMounted] = useState(false);

  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const handleClose = () => {
    if (isClosing || !isOpen) return;
    setIsClosing(true);
    const delay = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : ANIMATION_DURATION;
    closeTimer.current = setTimeout(() => {
      onClose();
      setIsClosing(false);
    }, delay);
  };

  useEffect(() => {
    setIsMounted(isOpen);
    setIsClosing(!isOpen);
    return () => clearTimeout(closeTimer.current);
  }, [isOpen]);

  useEffect(() => {
    const panel = modalRef.current;
    if (!panel || !isMounted || !isOpen) return;
    const previous = document.activeElement;
    panel.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isMounted, isOpen]);

  const handleKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      handleClose();
    }
    if (event.key !== 'Tab') return;
    const panel = modalRef.current;
    if (!panel) return;
    const targets = Array.from(panel.querySelectorAll<HTMLElement>(
      'a[href],button,input,select,textarea,[tabindex]'
    )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length);
    const first = targets[0] ?? panel;
    const last = targets.at(-1) ?? panel;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-2xl',
    lg: 'max-w-4xl',
    xl: 'max-w-6xl',
    full: 'max-w-[95vw] h-[95vh]'
  };

  if (!isMounted) return null;

  const isVisible = isOpen && !isClosing;

  return (
    <div 
      className={cn(
        "fixed inset-0 z-50",
        "transition-opacity duration-[180ms] ease-out",
        isVisible
          ? "opacity-100 visible pointer-events-auto" 
          : "opacity-0 pointer-events-none"
      )}
      aria-labelledby={typeof title === 'string' && title ? titleId : undefined}
      aria-label={typeof title === 'string' && title ? undefined : 'חלון פרטים'}
      role="dialog"
      onKeyDown={handleKeys}
      aria-modal="true"
      style={{ perspective: '1000px' }}
      onClick={closeOnOutsideClick ? handleClose : undefined}
    >
      {/* Overlay */}
      <div 
        className={cn(
          "fixed inset-0 bg-secondary-900/40 backdrop-blur-[3px]",
          "transition-opacity duration-[180ms] ease-out min-h-screen",
          isVisible ? "opacity-100" : "opacity-0"
        )} 
        style={{ minHeight: '100vh' }}
      />

      {/* Modal Container */}
      <div className="fixed inset-0">
        <div className="flex h-full items-center justify-center p-4 text-center">
          <div
            tabIndex={-1}
            ref={modalRef}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'relative w-full transform overflow-y-auto rounded-2xl bg-white text-right focus:outline-none',
              'shadow-warm-lg transition-[opacity,transform] duration-[180ms]',
              isVisible
                ? 'surface-enter opacity-100'
                : 'opacity-0 translate-y-2 scale-[.99]',
              (title || showCloseButton) && 'scroll-pt-20',
              sizeClasses[size],
              className
            )}
            style={{
              transformOrigin: 'center 100px',
              willChange: 'transform, opacity',
              transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.4, 1)',
              maxHeight: 'calc(100dvh - 2rem)'
            }}
          >
            {/* Header */}
            {(title || showCloseButton) && (
              <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-sm border-b border-secondary-100">
                <div className="px-4 py-2">
                  <div className="flex items-center justify-between gap-4">
                    {/* Empty div for spacing when no close button */}
                    {!showCloseButton && <div className="w-8" />}
                    
                    {/* Title Section */}
                    <div className="flex-1">
                      {typeof title === 'string' ? (
                        <h2 
                          className={cn(
                            `font-handwriting-${currentFont}`,
                            'text-lg font-medium text-secondary-700 text-center'
                          )}
                          id={titleId}
                        >
                          {title}
                        </h2>
                      ) : (
                        title
                      )}
                      {description && (
                        <p className="mt-1 text-sm text-secondary-500 text-center">
                          {description}
                        </p>
                      )}
                    </div>

                    {/* Close Button */}
                    {showCloseButton && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleClose}
                        className="w-11 h-11 !p-0 rounded-full"
                        aria-label="סגור"
                      >
                        ✖
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Content */}
            <div className={cn('p-6', contentClassName)}>
              {children}
            </div>

            {/* Footer */}
            {footer && (
              <div className="sticky bottom-0 bg-white/80 backdrop-blur-sm border-t border-secondary-100 px-6 py-4">
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Modal;
