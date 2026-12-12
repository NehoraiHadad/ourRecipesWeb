import ShoppingLink from './menu/ShoppingLink';
import { useVisibleRefresh } from '@/hooks/useVisibleRefresh';
import styles from './menu/Menu.module.css';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { menuService } from '@/services/menuService';
import { useNotification } from '@/context/NotificationContext';
import { Button } from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { usePendingItems } from '@/hooks/useShoppingSync';
import { pendingItems, cachedShopping, cacheShopping, discardBlocked, flushShopping, queueCheck } from '@/services/shoppingSync';
import type { ShoppingList } from '@/types';

interface ShoppingListDisplayProps {
  menuId: number;
  owner: string;
}

const ShoppingListDisplay: React.FC<ShoppingListDisplayProps> = ({
  menuId,
  owner,
}) => {
  const router = useRouter();
  const { addNotification } = useNotification();

  const [shoppingList, setShoppingList] = useState<ShoppingList>({});
  const [menuName, setMenuName] = useState('');
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
  const pending = usePendingItems(owner, menuId);
  const [missingOnly, setMissingOnly] = useState(false);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [shared, setShared] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [offline, setOffline] = useState(false);
  const generation = useRef(0);
  const checkedItems = new Set(Object.values(shoppingList).flat()
    .filter(item => pending.get(item.id)?.checked ?? item.is_checked).map(item => item.id));
  const blocked = Array.from(pending.values()).some(item => item.blocked || item.attempts >= 3);

  const loadShoppingList = useCallback(async () => {
    const id = ++generation.current;
    setLoadError(false);
    try {
      if (pendingItems(owner, menuId).size) await flushShopping(owner);
      const [{ menu }, { shopping_list: list }] = await Promise.all([
        menuService.getMenu(menuId), menuService.getShoppingList(menuId)
      ]);
      if (generation.current !== id) return;
      if (!menu || !list) throw new Error('Missing shopping list');
      setShared(Boolean(menu.shopping_shared));
      setMenuName(menu.name);
      setReadOnly(String(menu.user_id) !== owner);
      setShoppingList(list);
      if (String(menu.user_id) === owner) cacheShopping(owner, menuId, menu.name, list);
      setOffline(false);
    } catch (error) {
      if (generation.current !== id) return;
      const status = (error as { status?: number }).status;
      const saved = (!status || status === 408 || status >= 500) && cachedShopping(owner, menuId);
      if (saved) {
        setMenuName(saved.name);
        setShoppingList(saved.list);
        setOffline(true);
      } else setLoadError(true);
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }, [owner, menuId]);

  const invalidate = useCallback(() => { generation.current++; }, []);
  useEffect(() => {
    void loadShoppingList();
    const disconnected = () => setOffline(true);
    const connected = () => { void flushShopping(owner).then(loadShoppingList); };
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', connected);
    return () => {
      invalidate();
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', connected);
    };
  }, [invalidate, loadShoppingList, owner]);

  useVisibleRefresh(shared && !offline && !regenerating && !pending.size, async () => {
    const version = generation.current;
    try {
      const { shopping_list: latest } = await menuService.getShoppingList(menuId);
      if (!latest || version !== generation.current || pendingItems(owner, menuId).size) return;
      setShoppingList(latest);
      setSyncError(false);
    } catch { setSyncError(true); }
  });

  const handleToggleItem = async (itemId: number, atHome = false) => {
    if (regenerating || readOnly) return;
    const checked = !checkedItems.has(itemId);
    try {
      queueCheck(owner, menuId, itemId, checked, atHome);
    } catch {
      // With browser storage disabled, only report success after the server commits.
      try { await menuService.updateShoppingItemStatus(itemId, checked, atHome); }
      catch {
        addNotification({ message: 'השינוי לא נשמר. בדקו את החיבור ואת הגדרות האחסון.', type: 'error' });
        return;
      }
    }
    invalidate();
    setLastChecked(checked && missingOnly ? itemId : null);
    setShoppingList(prev => Object.fromEntries(Object.entries(prev).map(([category, items]) =>
      [category, items.map(item => item.id === itemId ? { ...item, is_checked: checked, at_home: checked && atHome } : item)])));
  };

  useEffect(() => {
    if (!loading && !loadError && !readOnly) cacheShopping(owner, menuId, menuName, shoppingList);
  }, [loading, loadError, readOnly, owner, menuId, menuName, shoppingList]);

  // Regenerate shopping list — opens the confirmation dialog; the actual
  // work happens in `confirmRegenerate`.
  const handleRegenerate = () => setShowRegenerateConfirm(true);

  const confirmRegenerate = async () => {
    if (offline || readOnly || pendingItems(owner, menuId).size) {
      setShowRegenerateConfirm(false);
      return;
    }
    invalidate();
    setLastChecked(null);
    invalidate();
    setRegenerating(true);

    try {
      const response = await menuService.regenerateShoppingList(menuId);

      if (response.shopping_list) {
        setShoppingList(response.shopping_list);
        cacheShopping(owner, menuId, menuName, response.shopping_list);
        addNotification({ message: 'רשימת הקניות עודכנה בהצלחה', type: 'success' });
      }
      setShowRegenerateConfirm(false);
    } catch (error) {
      console.error('Error regenerating shopping list:', error);
      addNotification({ message: 'שגיאה ביצירת רשימת הקניות', type: 'error' });
    } finally {
      setRegenerating(false);
    }
  };

  const allItems = Object.values(shoppingList).flat();
  const totalItems = allItems.length;
  const atHome = (id: number, saved?: boolean) => pending.get(id)?.atHome ?? saved;
  const homeCount = allItems.filter(item => checkedItems.has(item.id) && atHome(item.id, item.at_home)).length;
  const progress = totalItems ? Math.round(checkedItems.size / totalItems * 100) : 0;
  const complete = totalItems > 0 && checkedItems.size === totalItems;
  const undo = missingOnly && allItems.find(item => item.id === lastChecked && checkedItems.has(item.id));
  const visible = Object.entries(shoppingList).map(([category, items]) =>
    [category, items.filter(item => !missingOnly || !checkedItems.has(item.id))] as const
  ).filter(([, items]) => items.length).sort(([a], [b]) => a.localeCompare(b, 'he'));

  async function handleExportText() {
    const lines = [`רשימת קניות — ${menuName || 'תפריט'}`];
    for (const [category, items] of visible) {
      lines.push('', category);
      for (const item of items) {
        lines.push([checkedItems.has(item.id) ? '☑' : '☐', item.ingredient_name, item.quantity,
          item.notes && `(${item.notes})`].filter(Boolean).join(' '));
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      addNotification({ message: 'הרשימה הועתקה ללוח!', type: 'success' });
    } catch {
      addNotification({ message: 'לא ניתן להעתיק. בדקו את הרשאות הדפדפן.', type: 'error' });
    }
  }

  if (loadError) return <div role="alert" className="p-6 text-center">
    <p>לא הצלחנו לטעון את הרשימה</p><Button onClick={loadShoppingList}>ניסיון חוזר</Button>
  </div>;


  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <Spinner />
      </div>
    );
  }

  return (
    <div className={`${styles.printList} h-full overflow-y-auto bg-[#fcfbf8]`}>
      <div className={`${styles.surface} max-w-4xl mx-auto p-3`}>
        {/* Header */}
        <div className="px-3 pt-3 pb-1 mb-4">
        <div className="flex flex-wrap gap-2 justify-between items-start mb-4">
          <div>
            <h1 className="recipe-heading mb-1">
              רשימת קניות
            </h1>
            {menuName && (
              <p className="text-gray-600">{menuName}</p>
            )}
          </div>
          <Button
            className="print:hidden"
            variant="secondary"
            size="sm"
            onClick={() => router.push(`/menus/${menuId}`)}
          >
            חזרה לתפריט
          </Button>
        </div>

        {syncError && shared && <p role="alert">אין עדכון מהקונים האחרים. ננסה שוב בעוד כמה שניות.</p>}
        {readOnly && <p>רשימה לצפייה בלבד</p>}
        {(offline || pending.size > 0) && <aside role="status" className="print:hidden mb-3 rounded-lg bg-amber-50 p-3 text-amber-950">
          {offline && <p>מצב לא מקוון. השינויים יישלחו כשהחיבור יחזור.</p>}
          {!!pending.size && <p>שינויים הממתינים לסנכרון · {pending.size}</p>}
          {blocked && <p>חלק מהסימונים לא נשמרו. ייתכן שהרשימה השתנתה במכשיר אחר.</p>}
          <button className="underline py-2" onClick={() => void flushShopping(owner, menuId).then(loadShoppingList)}>סנכרון חוזר</button>
          {blocked && <button className="underline mx-3" onClick={() => {
            discardBlocked(owner, menuId);
            void loadShoppingList();
          }}>ביטול הסימונים שנכשלו וטעינה מחדש</button>}
        </aside>}
        {totalItems > 0 && <>
          <div className="flex flex-wrap justify-between gap-2 text-sm text-primary-900 font-semibold mb-2" role="status">
            <span key={String(complete)} className={complete ? styles.complete : undefined}>
              {homeCount ? (checkedItems.size - homeCount) + ' בסל · ' + homeCount + ' בבית · ' + (totalItems - checkedItems.size) + ' חסרים' : complete ? 'כל הפריטים בסל!' : `בסל · ${checkedItems.size} מתוך ${totalItems}`}
            </span>
            <bdi>{progress}%</bdi>
          </div>
          <div role="progressbar" aria-label="פריטים בסל" aria-valuemax={totalItems}
            aria-valuenow={checkedItems.size} className="w-full bg-primary-100 rounded-full h-2.5">
            <div className={`${styles.bar} bg-primary-900 h-full rounded-full`} style={{ width: `${progress}%` }} />
          </div>
          <label className="flex items-center gap-2 min-h-11 cursor-pointer mt-2 print:hidden">
            <input type="checkbox" className="size-5 accent-primary-900" checked={missingOnly}
              onChange={e => { setMissingOnly(e.target.checked); setLastChecked(null); }} />
            רק מה שחסר ({totalItems - checkedItems.size})
          </label>
          {!readOnly && <ShoppingLink menuId={menuId} shared={shared} disabled={offline || regenerating}
            onChange={value => { invalidate(); setShared(value); setSyncError(false); }} />}
          <details className="print:hidden">
            <summary className="cursor-pointer min-h-11 py-2 text-primary-900">העתקה, הדפסה ורענון</summary>
            <div className={`${styles.arrive} flex flex-wrap gap-2`}>
              <Button variant="secondary" size="sm" disabled={!visible.length} onClick={handleExportText}>
                {missingOnly ? 'העתקת החסרים' : 'העתקת הרשימה'}
              </Button>
              <Button variant="secondary" size="sm" disabled={!visible.length} onClick={() => window.print()}>הדפסה</Button>
              {!readOnly && <Button variant="secondary" size="sm" onClick={handleRegenerate}
                disabled={offline || regenerating || pending.size > 0}>
                {regenerating ? 'מעדכנים…' : 'יצירה מחדש'}
              </Button>}
            </div>
          </details>
        </>}
      </div>
      {undo && <div className="print:hidden flex items-center justify-between gap-3 mb-3 rounded-xl bg-primary-100 text-primary-900 px-4">
        <span role="status">{undo.ingredient_name} · {atHome(undo.id, undo.at_home) ? 'יש בבית' : 'נוסף לסל'}</span>
        <button className="shrink-0 underline min-h-11" onClick={() => handleToggleItem(undo.id)}>ביטול סימון</button>
      </div>}
      {/* Shopping list by category */}
      {totalItems > 0 ? (
        <div className="space-y-6">
          {!visible.length && <Button variant="secondary" className="w-full" onClick={() => setMissingOnly(false)}>הצגת הרשימה המלאה</Button>}
          {visible
            .map(([category, items]) => (
              <div
                key={category}
                className="bg-white rounded-xl shadow-[0_3px_16px_#243a3409] p-4 sm:p-6"
              >
                <h2 className="text-lg font-medium text-[#285b50] mb-2 flex items-center gap-2">
                  <span aria-hidden="true" className="text-xl">{getCategoryIcon(category)}</span>
                  {category}
                  <span className="text-sm font-normal text-gray-500">
                    ({items.length})
                  </span>
                </h2>

                <div className="space-y-2">
                  {items.map((item) => (
                    <div key={item.id} className={styles.cartItem}>
                      <label className="flex flex-1 gap-3 min-h-11 min-w-0 items-center cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={regenerating || readOnly}
                        checked={checkedItems.has(item.id)}
                        onChange={() => handleToggleItem(item.id)}
                        className="shrink-0 size-5 accent-primary-900"
                      />
                      <span className="flex-1 min-w-0">
                        <span className={`${styles.itemName} font-medium text-secondary-800`}>{item.ingredient_name}</span>
                        {item.notes && <span className="text-sm block text-secondary-700">{item.notes}</span>}
                      </span>
                      {item.quantity && <span className="max-w-[45%] text-sm text-primary-900 font-semibold">{item.quantity}</span>}
                      </label>
                      {!readOnly && (!checkedItems.has(item.id) || atHome(item.id, item.at_home)) && (
                        <button type="button" className="print:hidden text-sm px-2 min-h-11 text-primary-900 rounded-lg hover:bg-primary-50"
                          disabled={regenerating} aria-pressed={Boolean(atHome(item.id, item.at_home))}
                          aria-label={'יש בבית · ' + item.ingredient_name} onClick={() => handleToggleItem(item.id, !checkedItems.has(item.id))}>
                          {atHome(item.id, item.at_home) ? '✓ יש בבית' : 'יש בבית'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-md p-12 text-center">
          <div className="text-6xl mb-4">🛒</div>
          <h3 className="text-xl font-semibold text-gray-800 mb-2">
            רשימת הקניות ריקה
          </h3>
          <p className="text-gray-600 mb-4">
            לא נמצאו פריטים לקנייה
          </p>
          {!readOnly && <Button onClick={handleRegenerate} disabled={offline || regenerating || pending.size > 0}>
            {regenerating ? 'מייצר...' : 'ייצר רשימה'}
          </Button>}
        </div>
      )}

      <ConfirmDialog
        isOpen={showRegenerateConfirm}
        title="יצירת רשימה מחדש"
        message="האם לייצר מחדש את רשימת הקניות? סימונים יישמרו בפריטים שלא השתנו."
        confirmLabel="ייצר מחדש"
        isLoading={regenerating}
        onConfirm={confirmRegenerate}
        onClose={() => setShowRegenerateConfirm(false)}
      />
      </div>
    </div>
  );
};

// Helper function to get category icon
function getCategoryIcon(category: string): string {
  const icons: { [key: string]: string } = {
    ירקות: '🥬',
    'בשר ודגים': '🥩',
    'מוצרי חלב': '🥛',
    'דגנים ואפייה': '🌾',
    'שימורים ומוכנים': '🥫',
    'תבלינים ורטבים': '🧂',
    פירות: '🍎',
    קפואים: '🧊',
    'מוצרי יסוד': '🛒',
  };

  return icons[category] || '📦';
}

export default ShoppingListDisplay;
