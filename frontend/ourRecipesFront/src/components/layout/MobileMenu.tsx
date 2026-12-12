import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { FontSwitcher } from '@/components/FontSwitcher'
import { Navigation } from './Navigation'

interface MobileMenuProps {
  isOpen: boolean
  onClose: () => void
  canEdit: boolean
  authenticated: boolean
  onLogout: () => void
}

export function MobileMenu({ isOpen, onClose, canEdit, authenticated, onLogout }: MobileMenuProps) {
  const drawer = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const panel = drawer.current
    if (!panel || !isOpen) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    const resize = () => { if (desktop.matches) onClose() }
    desktop.addEventListener('change', resize)
    panel.showModal()
    return () => {
      desktop.removeEventListener('change', resize)
      panel.close()
    }
  }, [isOpen, onClose])

  return (
    <dialog id="navigation-drawer" ref={drawer} aria-labelledby="navigation-title"
      className="navigation-drawer fixed inset-y-0 right-0 left-auto m-0 h-full max-h-full w-80 max-w-[92vw] bg-white text-secondary-900 shadow-xl backdrop:bg-secondary-900/40"
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="flex min-h-full flex-col">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 id="navigation-title" className="text-lg text-primary-900">המתכונים שלנו</h2>
          <button onClick={onClose} aria-label="סגור תפריט" className="w-11 h-11 rounded-full bg-secondary-50 text-2xl">×</button>
        </div>
        <Navigation canEdit={canEdit} onNavigate={onClose} />
        <details className="border-y">
          <summary className="cursor-pointer p-5 font-medium">העדפות תצוגה</summary>
          <FontSwitcher variant="menu" />
        </details>
        <div className="mt-auto p-5">
          {authenticated
            ? <button className="w-full min-h-11 text-red-700 rounded-xl bg-red-50"
                onClick={() => { onClose(); onLogout() }}>התנתק</button>
            : <Link className="block p-3 text-primary-900" href="/login" onClick={onClose}>התחבר</Link>}
        </div>
      </div>
    </dialog>
  )
}
