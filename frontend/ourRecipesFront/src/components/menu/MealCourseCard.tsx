import Image from 'next/image';
import React from 'react';
import { LightbulbIcon, ChartBarIcon } from '@/components/ui/icons';
import { ClockIcon } from '@/components/ui/ClockIcon';
import type { PlannedCourse } from '@/types';

/**
 * One course row — the dish, why the planner picked it, and its timings.
 *
 * Shared by the saved menu (`MenuDisplay`) and the AI preview
 * (`MenuGenerator`): both used to keep their own copy of this markup, which is
 * how the preview's copy quietly rendered every course as "מתכון לא זמין"
 * while the saved one was fine. The two differ only in what they let you do
 * with a course, so the actions come in as a slot.
 */
interface MealCourseCardProps {
  course: PlannedCourse;
  /** Called with the recipe's `telegram_id` — the key the recipe page looks up by. */
  onOpenRecipe?: (telegramId?: number) => void;
  actions?: React.ReactNode;
}

export const MealCourseCard: React.FC<MealCourseCardProps> = ({ course, onOpenRecipe, actions }) => {
  const recipe = course.recipe;
  const title = recipe?.title || 'מתכון לא זמין';
  const duration = recipe?.cooking_time || recipe?.preparation_time;
  const canOpen = Boolean(onOpenRecipe && recipe?.telegram_id);

  return (
    <article className="relative rounded-xl border border-secondary-200 bg-white p-3 sm:p-4">
      <div className="flex items-start gap-3">
        {recipe?.image_url && (
          <Image unoptimized width={80} height={80} src={recipe.image_url} alt=""
            className="h-16 w-16 rounded-xl object-cover sm:h-20 sm:w-20" />
        )}
        <div className="min-w-0 flex-1">
          {course.course_type && <p className="text-sm text-secondary-700">{course.course_type}</p>}
          <h3 className="text-lg font-semibold">
            {canOpen ? (
              <button type="button" onClick={() => onOpenRecipe?.(recipe?.telegram_id)}
                className="text-right text-primary-900 underline decoration-primary-300 underline-offset-4 hover:decoration-primary-900 after:absolute after:inset-0">
                {title}
              </button>
            ) : title}
          </h3>
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-sm text-secondary-700">
            {!!duration && <span className="flex items-center gap-1">
              <ClockIcon className="w-4 h-4" />
              {duration} דק׳ {recipe?.cooking_time ? 'בישול' : 'הכנה'}
            </span>}
            {recipe?.difficulty && <span className="flex items-center gap-1">
              <ChartBarIcon size="xs" />
              {recipe.difficulty}
            </span>}
            {!!recipe?.servings && <span>{recipe.servings} מנות במקור</span>}
          </div>
        </div>
      </div>
      {course.ai_reason && (
        <p className="text-sm text-secondary-700 mt-3 flex items-start gap-2">
          <LightbulbIcon size="xs" className="flex-shrink-0 mt-0.5" />
          {course.ai_reason}
        </p>
      )}
      {actions && <div role="group" aria-label={title} className="relative flex flex-wrap gap-2 mt-3">
        {actions}
      </div>}
    </article>
  );
};

export default MealCourseCard;
