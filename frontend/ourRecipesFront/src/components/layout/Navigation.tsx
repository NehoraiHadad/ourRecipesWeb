import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/utils/cn'

const links = [
  ['/', 'מתכונים'],
  ['/menus', 'תפריטים'],
  ['/places', 'מקומות'],
  ['/manage', 'ניהול מתכונים'],
  ['/ai', 'חיבור AI'],
]

export function Navigation({ canEdit, onNavigate }: { canEdit: boolean; onNavigate?: () => void }) {
  const path = usePathname()
  return (
    <nav aria-label="ניווט ראשי" className={onNavigate ? 'grid gap-1 p-3' : 'hidden lg:flex gap-1'}>
      {links.map(([href, title]) => {
        if (href === '/manage' && !canEdit) return null
        const active = href === '/' ? path === '/' || path.startsWith('/recipe/')
          : path === href || path.startsWith(href + '/')
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
            className={cn('relative flex items-center min-h-11 px-3 rounded-xl font-medium transition-colors',
              active ? 'bg-primary-50 text-primary-900' : 'text-secondary-700 hover:bg-secondary-50')}>
            {title}
            {active && <span aria-hidden className="nav-mark absolute right-0 h-5 w-1 rounded-full bg-primary-900 lg:inset-x-1/4 lg:bottom-0 lg:h-0.5 lg:w-auto" />}
          </Link>
        )
      })}
      <a href="/offline-recipes.html" onClick={onNavigate}
        className="flex items-center min-h-11 px-3 rounded-xl text-secondary-700 hover:bg-secondary-50">מתכונים בלי רשת</a>
    </nav>
  )
}
