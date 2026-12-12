import styles from './menu/Menu.module.css';
import CookingTimeline from './menu/CookingTimeline';
import RecipePicker from './menu/RecipePicker';
import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { menuService } from '@/services/menuService';
import { useAuthContext } from '@/context/AuthContext';
import { useNotification } from '@/context/NotificationContext';
import { Button } from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import Modal from '@/components/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import RecipeDetails from '@/components/recipe/RecipeDetails';
import DuplicateMenu from '@/components/menu/DuplicateMenu';
import MealCourseCard from '@/components/menu/MealCourseCard';
import { RecipeService } from '@/services/recipeService';
import type { Menu } from '@/types';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import {
  ShoppingListIcon,
  PlusIcon,
  LockIcon,
  UnlockIcon,
  ClipboardIcon,
  TrashIcon,
  LightbulbIcon,
  RefreshIcon,
  XIcon,
} from '@/components/ui/icons';

interface MenuDisplayProps {
  menu: Menu;
  onMenuUpdated?: (menu: Menu) => void;
  onMenuDeleted?: () => void;
}

const MenuDisplay: React.FC<MenuDisplayProps> = ({
  menu: initialMenu,
  onMenuUpdated,
  onMenuDeleted,
}) => {
  const router = useRouter();
  const { addNotification } = useNotification();

  const [menu, setMenu] = useState<Menu>(initialMenu);
  const [loading, setLoading] = useState<boolean>(false);

  // For viewing a recipe
  const [viewingRecipe, setViewingRecipe] = useState<SerializedRecipe | null>(null);
  const [loadingRecipe, setLoadingRecipe] = useState<boolean>(false);

  // For replacing a recipe
  const [selectedRecipe, setSelectedRecipe] = useState<{
    mealId: number;
    recipeId: number;
  } | null>(null);
  const isPublic = menu.is_public;
  const { authState } = useAuthContext();
  const [stale, setStale] = useState(false);
  const canManage = !!authState.user && String(authState.user.id) === String(menu.user_id) && !stale;

  // For adding recipe to meal
  const [addingToMeal, setAddingToMeal] = useState<number | null>(null);

  // For adding new meal
  const [showAddMealModal, setShowAddMealModal] = useState<boolean>(false);
  const [newMealType, setNewMealType] = useState<string>('ארוחת ערב');
  const [newMealTime, setNewMealTime] = useState<string>('');

  // Single shared confirmation dialog (Stage F3) driving all three delete
  // actions below, instead of `window.confirm` per action.
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: 'deleteMenu' }
    | { kind: 'deleteRecipe'; mealId: number; recipeId: number }
    | { kind: 'deleteMeal'; mealId: number }
    | null
  >(null);
  const [isConfirming, setIsConfirming] = useState<boolean>(false);

  // Format date
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('he-IL', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  // Get dietary type label
  const getDietaryLabel = (type?: string) => {
    const labels = {
      meat: 'בשרי',
      dairy: 'חלבי',
      pareve: 'פרווה',
    };
    return type ? labels[type as keyof typeof labels] || type : 'כללי';
  };

  // Handle recipe click to VIEW the recipe.
  // Menu rows carry the DB primary key (`recipe_id`), but every recipe endpoint
  // is keyed by `telegram_id` — so the lookup uses the embedded summary's id.
  const recipeRequest = useRef(0);
  const handleRecipeClick = async (telegramId?: number) => {
    if (!telegramId) {
      addNotification({ message: 'המתכון אינו זמין', type: 'error' });
      return;
    }

    const request = ++recipeRequest.current;
    setLoadingRecipe(true);

    try {
      const recipe = await RecipeService.fetchRecipe(telegramId);
      if (request === recipeRequest.current) setViewingRecipe(recipe);
    } catch (error) {
      if (request !== recipeRequest.current) return;
      console.error('Error loading recipe:', error);
      addNotification({ message: 'שגיאה בטעינת המתכון', type: 'error' });
    } finally {
      if (request === recipeRequest.current) setLoadingRecipe(false);
    }
  };

  const handleReplaceClick = (mealId: number, recipeId: number) => {
    setSelectedRecipe({ mealId, recipeId });
  };

  // Handle recipe replacement
  const handleReplaceRecipe = async (newRecipeId: number) => {
    if (!selectedRecipe) return;

    setLoading(true);

    try {
      await menuService.replaceRecipe(
        menu.id,
        selectedRecipe.mealId,
        selectedRecipe.recipeId,
        newRecipeId
      );

      await refreshMenu();

      addNotification({ message: 'המתכון הוחלף בהצלחה!', type: 'success' });
      setSelectedRecipe(null);
    } catch (error) {
      console.error('Error replacing recipe:', error);
      addNotification({ message: 'שגיאה בהחלפת המתכון', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // Handle share toggle
  const handleShareToggle = async () => {
    setLoading(true);

    try {
      const response = await menuService.updateMenu(menu.id, {
        is_public: !isPublic,
      });

      if (response.menu) {
        onMenuUpdated?.(response.menu);
        setMenu(response.menu);
        addNotification({
          message: response.menu.is_public ? 'התפריט שותף בהצלחה!' : 'השיתוף בוטל',
          type: 'success'
        });
      }
    } catch (error) {
      console.error('Error toggling share:', error);
      addNotification({ message: 'שגיאה בשיתוף התפריט', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // Copy share link
  const handleCopyShareLink = async () => {
    const success = await menuService.copyShareLink(menu.share_token);

    if (success) {
      addNotification({ message: 'הקישור הועתק ללוח!', type: 'success' });
    } else {
      addNotification({ message: 'שגיאה בהעתקת הקישור', type: 'error' });
    }
  };

  // Delete triggers — open the shared confirmation dialog instead of
  // `window.confirm`. The actual work happens in `executeConfirmedAction`.
  const handleDelete = () => setPendingConfirm({ kind: 'deleteMenu' });

  const handleDeleteRecipe = (mealId: number, recipeId: number) =>
    setPendingConfirm({ kind: 'deleteRecipe', mealId, recipeId });

  const handleDeleteMeal = (mealId: number) => setPendingConfirm({ kind: 'deleteMeal', mealId });

  // The write has already committed. If the follow-up GET fails, retry the
  // read alone so a user cannot accidentally add the same meal twice.
  const refreshMenu = async () => {
    try {
      const response = await menuService.getMenu(menu.id);
      if (!response.menu) throw new Error('Missing menu after update');
      setMenu(response.menu);
      onMenuUpdated?.(response.menu);
      setStale(false);
    } catch {
      setStale(true);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;

    setIsConfirming(true);
    try {
      switch (pendingConfirm.kind) {
        case 'deleteMenu':
          await menuService.deleteMenu(menu.id);
          addNotification({ message: 'התפריט נמחק בהצלחה', type: 'success' });
          setPendingConfirm(null);
          if (onMenuDeleted) {
            onMenuDeleted();
          } else {
            router.push('/menus');
          }
          return;

        case 'deleteRecipe':
          await menuService.deleteRecipeFromMeal(menu.id, pendingConfirm.mealId, pendingConfirm.recipeId);
          await refreshMenu();
          addNotification({ message: 'המתכון הוסר בהצלחה!', type: 'success' });
          break;

        case 'deleteMeal':
          await menuService.deleteMeal(menu.id, pendingConfirm.mealId);
          await refreshMenu();
          addNotification({ message: 'הארוחה נמחקה בהצלחה!', type: 'success' });
          break;
      }
      setPendingConfirm(null);
    } catch (error) {
      console.error('Error executing confirmed action:', error);
      addNotification({ message: 'שגיאה בביצוע הפעולה', type: 'error' });
    } finally {
      setIsConfirming(false);
    }
  };

  const confirmDialogText: Record<
    'deleteMenu' | 'deleteRecipe' | 'deleteMeal',
    { title: string; message: string }
  > = {
    deleteMenu: { title: 'מחיקת תפריט', message: 'מחיקת התפריט תמחק גם את רשימת הקניות שלו ותבטל את הקישור המשותף. להמשיך?' },
    deleteRecipe: { title: 'הסרת מתכון', message: 'להסיר את המתכון מהארוחה ולעדכן את רשימת הקניות? המתכון יישאר בספר המתכונים.' },
    deleteMeal: { title: 'מחיקת ארוחה', message: 'למחוק את הארוחה ולעדכן את רשימת הקניות?' }
  };

  // Handle add recipe to meal
  const handleAddRecipeToMeal = async (mealId: number, recipeId: number) => {
    setLoading(true);

    try {
      await menuService.addRecipeToMeal(menu.id, mealId, recipeId);

      await refreshMenu();

      addNotification({ message: 'המתכון נוסף בהצלחה!', type: 'success' });
      setAddingToMeal(null);
    } catch (error) {
      console.error('Error adding recipe:', error);
      addNotification({ message: 'שגיאה בהוספת המתכון', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // Handle add new meal
  const handleAddMeal = async () => {
    if (!newMealType.trim()) {
      addNotification({ message: 'נא לבחור סוג ארוחה', type: 'error' });
      return;
    }

    setLoading(true);

    try {
      await menuService.addMealToMenu(menu.id, newMealType, newMealTime || undefined);

      await refreshMenu();

      addNotification({ message: 'הארוחה נוספה בהצלחה!', type: 'success' });
      setShowAddMealModal(false);
      setNewMealType('ארוחת ערב');
      setNewMealTime('');
    } catch (error) {
      console.error('Error adding meal:', error);
      addNotification({ message: 'שגיאה בהוספת הארוחה', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#fcfbf8]">
      <div className={`${styles.surface} ${styles.arrive} max-w-4xl mx-auto p-3 sm:p-6`}>
        {/* Header */}
        <div className="bg-white rounded-2xl shadow-warm p-4 sm:p-6 mb-6">
        <div className="flex flex-wrap gap-3 justify-between items-center mb-4">
          <div>
            <h1 className="recipe-heading mb-2">
              {menu.name}
            </h1>
            {menu.description && (
              <p className="text-secondary-700">
                {menu.description}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push('/menus')}
            >
              חזרה לתפריטים
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-sm text-secondary-700">
          {menu.event_type && (
            <div className="flex items-center gap-1">
              <span className="font-semibold">סוג אירוע:</span>
              <span>{menu.event_type}</span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <span className="font-semibold">סועדים:</span>
            <span>{menu.total_servings}</span>
          </div>
          {menu.dietary_type && (
            <div className="flex items-center gap-1">
              <span className="font-semibold">כשרות:</span>
              <span>{getDietaryLabel(menu.dietary_type)}</span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <span className="font-semibold">נוצר:</span>
            <span>{formatDate(menu.created_at)}</span>
          </div>
        </div>

        <p className="mt-2 text-sm text-secondary-700">
          {!canManage ? 'תפריט לצפייה בלבד' : isPublic ? 'כל מי שברשותו הקישור יכול לצפות בתפריט ובמתכונים. ביטול השיתוף יבטל את הקישור.' : 'תפריט פרטי. יצירת קישור תאפשר לכל מי שיקבל אותו לצפות בתפריט ובמתכונים.'}
        </p>
        {stale && <div role="alert" className="mt-3 bg-amber-50 text-amber-950 p-3 rounded-xl">
          השינוי נשמר, אבל התצוגה לא התעדכנה.
          <button className="underline mx-1 py-2" onClick={refreshMenu}>טעינה חוזרת של התפריט</button>
        </div>}
        {/* Actions */}
        <div className="grid grid-cols-2 sm:flex gap-2 mt-4 pt-4 border-t border-gray-200 flex-wrap">
          <Button
            variant={menu.meals?.length ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => router.push(`/menus/${menu.id}/shopping-list`)}
          >
            <ShoppingListIcon size="sm" className="ml-1" />
            רשימת קניות
          </Button>
          {canManage && <>
            <Button
              variant={menu.meals?.length ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => setShowAddMealModal(true)}
              disabled={loading}
            >
              <PlusIcon size="sm" className="ml-1" />
              הוסף ארוחה
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleShareToggle}
              disabled={loading}
            >
              {isPublic ? (
                <>
                  <UnlockIcon size="sm" className="ml-1" />
                  ביטול שיתוף
                </>
              ) : (
                <>
                  <LockIcon size="sm" className="ml-1" />
                  יצירת קישור שיתוף
                </>
              )}
            </Button>
            <DuplicateMenu menu={menu} disabled={loading} />
            {isPublic && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyShareLink}
              >
                <ClipboardIcon size="sm" className="ml-1" />
                העתק קישור
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDelete}
              disabled={loading}
              className="text-red-700 hover:bg-red-50"
            >
              <TrashIcon size="sm" className="ml-1" />
              מחק
            </Button>
          </>}
        </div>

        {/* AI Reasoning */}
        {menu.ai_reasoning && (
          <div className="mt-4 p-3 bg-primary-50 rounded-md">
            <p className="text-sm text-primary-900 flex items-start gap-2">
              <LightbulbIcon size="sm" className="flex-shrink-0 mt-0.5" />
              <span>
                <span className="font-semibold">למה בחרנו ככה?</span> {menu.ai_reasoning}
              </span>
            </p>
          </div>
        )}
      </div>

      {/* Meals */}
      {menu.meals && menu.meals.length > 0 ? (
        <div className="space-y-6">
          {menu.meals.map((meal) => (
            <div
              key={meal.id}
              className="bg-white rounded-2xl shadow-warm p-4 sm:p-6"
            >
              <div className="flex flex-wrap gap-3 justify-between items-center mb-4">
                <h2 className="text-xl font-medium text-secondary-800">
                  {meal.meal_type}
                  {meal.meal_time && (
                    <span className="text-sm text-secondary-700 mr-2">
                      ({meal.meal_time})
                    </span>
                  )}
                </h2>
                {canManage && <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setAddingToMeal(meal.id)}
                    disabled={loading}
                  >
                    <PlusIcon size="sm" className="ml-1" />
                    הוסף מתכון
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleDeleteMeal(meal.id)}
                    disabled={loading}
                    className="text-red-700 hover:bg-red-50"
                  >
                    <TrashIcon size="sm" className="ml-1" />
                    מחק ארוחה
                  </Button>
                </div>}
              </div>

              {meal.notes && (
                <p className="text-secondary-700 mb-4">
                  {meal.notes}
                </p>
              )}

              {!!meal.recipes?.length && !stale && (
                <CookingTimeline meal={meal} onOpenRecipe={handleRecipeClick} />
              )}
              <div className="space-y-4">
                {meal.recipes && meal.recipes.length > 0 ? (
                  meal.recipes.map((mealRecipe) => (
                    <MealCourseCard
                      key={mealRecipe.id}
                      course={mealRecipe}
                      onOpenRecipe={handleRecipeClick}
                      actions={canManage &&
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={loading}
                            onClick={() => handleReplaceClick(meal.id, mealRecipe.recipe_id)}
                          >
                            <RefreshIcon size="sm" className="ml-1" />
                            החלף
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={loading}
                            onClick={() => handleDeleteRecipe(meal.id, mealRecipe.recipe_id)}
                            className="text-red-700 hover:bg-red-50"
                          >
                            <XIcon size="sm" className="ml-1" />
                            הסר
                          </Button>
                        </>
                      }
                    />
                  ))
                ) : (
                  <p className="text-secondary-700">
                    אין מתכונים בארוחה זו
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-warm p-4 sm:p-6">
          <p className="text-secondary-700 text-center">
            אין ארוחות בתפריט זה
          </p>
        </div>
      )}

      {selectedRecipe && (
        <RecipePicker busy={loading} source={{ menuId: menu.id, ...selectedRecipe }}
          onClose={() => setSelectedRecipe(null)} onPick={recipe => handleReplaceRecipe(recipe.id)} />
      )}

      {/* Recipe View Modal */}
      <Modal
        isOpen={!!viewingRecipe || loadingRecipe}
        onClose={() => {
          recipeRequest.current++;
          setLoadingRecipe(false);
          setViewingRecipe(null);
        }}
        title={viewingRecipe?.title ?? undefined}
      >
        {loadingRecipe && (
          <div className="flex justify-center items-center p-8">
            <Spinner message="טוען מתכון..." />
          </div>
        )}

        {viewingRecipe && !loadingRecipe && (
          <RecipeDetails
            recipe={viewingRecipe}
            isEditing={false}
            onEditStart={() => {}}
            onEditEnd={() => {}}
          />
        )}
      </Modal>

      {addingToMeal !== null && (
        <RecipePicker adding busy={loading} onClose={() => setAddingToMeal(null)}
          onPick={recipe => handleAddRecipeToMeal(addingToMeal, recipe.id)} />
      )}

      {/* Add Meal Modal */}
      <Modal title="הוסף ארוחה חדשה" isOpen={showAddMealModal} size="sm"
        onClose={() => { if (!loading) setShowAddMealModal(false); }}>
        <div className="space-y-4">
          <div>
            <label htmlFor="meal-type" className="block text-sm font-medium mb-2 text-secondary-700">
              סוג ארוחה *
            </label>
            <select
              id="meal-type" disabled={loading}
              value={newMealType}
              onChange={(e) => setNewMealType(e.target.value)}
              className="w-full p-2 border border-secondary-200 rounded-lg
                       bg-white text-secondary-900
                       focus:ring-2 focus:ring-primary-100 transition-all"
            >
              <option value="ארוחת ערב שבת">ארוחת ערב שבת</option>
              <option value="ארוחת בוקר שבת">ארוחת בוקר שבת</option>
              <option value="ארוחת צהריים שבת">ארוחת צהריים שבת</option>
              <option value="סעודה שלישית">סעודה שלישית</option>
              <option value="ארוחת בוקר">ארוחת בוקר</option>
              <option value="ארוחת צהריים">ארוחת צהריים</option>
              <option value="ארוחת ערב">ארוחת ערב</option>
              <option value="קידוש">קידוש</option>
            </select>
          </div>

          <div>
            <label htmlFor="meal-time" className="block text-sm font-medium mb-2 text-secondary-700">
              שעת הארוחה (אופציונלי)
            </label>
            <input
              type="time"
              id="meal-time" disabled={loading}
              value={newMealTime}
              onChange={(e) => setNewMealTime(e.target.value)}
              className="w-full p-2 border border-secondary-200 rounded-lg
                       bg-white text-secondary-900
                       focus:ring-2 focus:ring-primary-100 transition-all"
            />
          </div>

          <div className="flex gap-2 pt-4">
            <Button
              onClick={handleAddMeal}
              disabled={loading || !newMealType.trim()}
              variant="primary"
              className="flex-1"
            >
              הוסף
            </Button>
            <Button
              disabled={loading}
              onClick={() => setShowAddMealModal(false)}
              variant="secondary"
              className="flex-1"
            >
              ביטול
            </Button>
          </div>
        </div>
      </Modal>

      {loading && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6">
            <Spinner />
          </div>
        </div>
      )}

      {/* Shared delete confirmation (menu / meal / recipe-from-meal) */}
      <ConfirmDialog
        isOpen={!!pendingConfirm}
        title={pendingConfirm ? confirmDialogText[pendingConfirm.kind].title : undefined}
        message={pendingConfirm ? confirmDialogText[pendingConfirm.kind].message : ''}
        isLoading={isConfirming}
        onConfirm={executeConfirmedAction}
        onClose={() => setPendingConfirm(null)}
      />
      </div>
    </div>
  );
};

export default MenuDisplay;
