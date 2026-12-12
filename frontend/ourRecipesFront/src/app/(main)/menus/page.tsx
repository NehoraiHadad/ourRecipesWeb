'use client';

import { NotebookSketch } from '@/components/ui/NotebookSketch';
import React, { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import styles from '@/components/menu/Menu.module.css';
import { ShoppingListIcon } from '@/components/ui/icons';
import WeeklyPlanner from '@/components/menu/WeeklyPlanner';
import { useAuthContext } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { menuService } from '@/services/menuService';
import { useNotification } from '@/context/NotificationContext';
import { Button } from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import type { Menu } from '@/types';

export default function MenusPage() {
  const router = useRouter();
  const { authState } = useAuthContext();
  const owner = authState.user && String(authState.user.id);
  const { addNotification } = useNotification();

  const [menus, setMenus] = useState<Menu[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState<boolean>(true);

  const loadMenus = useCallback(async (next = 1) => {
    setFailed(false);
    setLoading(true);

    try {
      const response = await menuService.getUserMenus(next);

      if (response.menus) {
        setMenus(prev => next === 1 ? response.menus : [...prev, ...response.menus]);
        setPage(next);
        setMore(response.hasMore);
      }
    } catch (error) {
      setFailed(true);
      addNotification({ message: 'שגיאה בטעינת התפריטים', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [addNotification]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('he-IL', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const getDietaryLabel = (type?: string) => {
    const labels = {
      meat: 'בשרי',
      dairy: 'חלבי',
      pareve: 'פרווה',
    };
    return type ? labels[type as keyof typeof labels] || type : '';
  };

  const query = filter.trim().toLocaleLowerCase();
  const results = menus.filter(menu => [menu.name, menu.event_type].join(' ').toLocaleLowerCase().includes(query));

  if (loading && !menus.length) {
    return (
      <div className="h-full flex justify-center items-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-[#fcfbf8]">
      <div className={`${styles.surface} max-w-6xl mx-auto p-4 sm:p-6`}>
        <div className="flex flex-wrap gap-3 justify-between items-center mb-5">
          <h1 className="recipe-heading">
            התפריטים שלי
          </h1>
          {!!menus.length && <Button variant="primary" onClick={() => router.push('/menus/new')}>
            + תפריט חדש
          </Button>}
        </div>

        {failed && <div role="alert">לא הצלחנו לטעון את התפריטים. <button className="underline" onClick={() => loadMenus(menus.length ? page + 1 : 1)}>ניסיון חוזר</button></div>}
        {owner && <WeeklyPlanner key={owner} owner={owner} menus={menus} more={more} />}
        {menus.length > 0 && <input className="bg-white border rounded-lg p-3 mb-4 w-full" type="search"
          placeholder="סינון התפריטים שנטענו לפי שם או אירוע" aria-label="סינון תפריטים" value={filter} onChange={e => setFilter(e.target.value)} />}
        {menus.length > 0 ? (
          <>
            {query && <p role="status" className="mb-4 text-sm text-secondary-700">
              {results.length ? `תוצאות מתוך התפריטים שנטענו · ${results.length}` : 'לא נמצאו תפריטים מתאימים ברשימה שנטענה.'}
              <button className="underline text-primary-900 mx-2 py-2" onClick={() => setFilter('')}>ניקוי סינון</button>
            </p>}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {results.map(menu => (
                <article key={menu.id} className={`${styles.arrive} flex flex-col bg-white rounded-2xl shadow-warm border border-secondary-100`}>
                  <Link href={`/menus/${menu.id}`} className="flex-1 rounded-t-2xl p-5 hover:bg-primary-50 motion-safe:transition-colors">
                    <div className="flex gap-2 justify-between items-center text-sm mb-3">
                      <span className="text-secondary-700">{formatDate(menu.created_at)}</span>
                      <span className="bg-primary-50 text-primary-900 px-2 py-1 rounded-lg">{menu.is_public ? 'משותף בקישור' : 'פרטי'}</span>
                    </div>
                    <h2 className="text-xl font-medium text-secondary-900 mb-2">{menu.name}</h2>
                    {menu.description && <p className="text-secondary-700 text-sm mb-3 line-clamp-2">{menu.description}</p>}
                    <div className="text-sm text-secondary-700">
                      {[menu.event_type, `${menu.total_servings} סועדים`, getDietaryLabel(menu.dietary_type)].filter(Boolean).join(' · ')}
                    </div>
                  </Link>
                  <div className="mx-5 border-t border-secondary-100 flex flex-wrap gap-2 items-center justify-between py-1 text-sm">
                    <span>{menu.meals?.length === 1 ? 'ארוחה אחת' : `${menu.meals?.length ?? 0} ארוחות`}</span>
                    <Link aria-label={`רשימת קניות עבור ${menu.name}`} href={`/menus/${menu.id}/shopping-list`}
                      className="flex items-center gap-1 min-h-11 font-semibold text-primary-900 hover:underline">
                      <ShoppingListIcon size="sm" /> רשימת קניות
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : failed ? null : (
          <div className="py-12 px-5 sm:py-16 text-center">
            <NotebookSketch kind="menu" />
            <h2 className="text-lg font-medium text-secondary-800 mb-2">
              מה נגיש לשולחן?
            </h2>
            <p className="text-secondary-700 max-w-sm mx-auto mb-6">
              בחרו את הארוחות ואת מספר הסועדים. כשתשמרו את התפריט, נכין גם רשימת קניות.
            </p>
            <Button variant="primary" onClick={() => router.push('/menus/new')}>
              יצירת תפריט ראשון
            </Button>
          </div>
        )}
        {more && !failed && <Button className="mt-5" disabled={loading} onClick={() => loadMenus(page + 1)}>תפריטים נוספים</Button>}
      </div>
    </div>
  );
}
