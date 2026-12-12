import { useState } from 'react';
import Image from 'next/image';
import { useFavorites } from '@/contexts/FavoritesContext';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import styles from '../discovery.module.css';

export function FavoriteButton({ id, title }: { id: number; title: string }) {
  const { toggleFavorite, isFavorite } = useFavorites();
  const selected = isFavorite(id);
  return (
    <button
      type="button"
      onClick={() => toggleFavorite(id)}
      aria-pressed={selected}
      aria-label={'מועדפים · ' + title}
      title={selected ? 'הסר ממועדפים' : 'הוסף למועדפים'}
      className={[styles.favorite, 'relative grid place-items-center rounded-full w-11 h-11 shrink-0',
        'focus-visible:ring-2 focus-visible:ring-primary-900 motion-safe:transition-colors',
        selected ? 'bg-rose-50 text-rose-700' : 'text-secondary-700 hover:text-rose-700 hover:bg-rose-50'
      ].join(' ')}
    >
      <svg aria-hidden="true" className="w-6 h-6" viewBox="0 0 62 50" fill={selected ? 'currentColor' : 'none'}
        stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round">
        <path d="M30 44C24 36 1 26 5 12C9 -1 26 5 29 17C34 0 53 1 54 15C56 26 42 32 30 44Z" />
      </svg>
    </button>
  );
}

// Small pen illustrations distinguish recipes that have no photograph.
function DishSketch({ title }: { title: string }) {
  const sweet = /עוג|קינוח|שוקולד|טארט|גליד/.test(title);
  const fresh = /סלט|ירקות|עשבי/.test(title);
  return (
    <svg aria-hidden="true" width="56" height="56" viewBox="0 0 60 60"
      fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {sweet ? <>
        <path fill="#e6a774" fillOpacity=".18" d="M8 30L36 18Q48 19 51 26L50 43Q31 45 9 44Z" />
        <path d="M8 30Q29 32 51 26M10 37Q33 39 50 34M6 47Q37 49 54 45" />
        <path fill="#cb6b5a" stroke="#a95846" d="M28 20C25 11 40 11 36 19C34 23 30 22 28 20Z" />
        <path d="M32 14Q32 10 38 8" />
      </> : <>
        <path fill="currentColor" fillOpacity=".06" d="M7 28Q12 46 28 46Q45 48 53 27Q30 31 7 28Z"/>
        <path d="M20 48Q30 50 39 48M12 32Q14 37 20 39" />
        {fresh ? <>
          <path d="M11 27Q8 16 23 22Q20 14 14 15Q24 12 29 26Q34 13 46 13Q44 22 36 24Q49 16 48 27M32 25L39 19" />
          <circle cx="21" cy="25" r="4" stroke="#ae6045" fill="#d99a73" />
        </> : <>
          <path d="M6 28Q28 21 53 27" />
          <path stroke="#b67442" d="M21 20C25 15 16 16 20 10M30 18C35 14 25 11 31 6M39 20C44 16 36 14 41 11" />
        </>}
      </>}
    </svg>
  );
}

const difficulty = { easy: 'קל', medium: 'בינוני', hard: 'מאתגר' };

export function RecipeCard({ recipe, list, onClick }: {
  recipe: SerializedRecipe; list: boolean; onClick: () => void;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const photo = failedImage === recipe.image_url ? null : recipe.image_url;
  const title = recipe.title?.trim() || 'מתכון ללא שם';
  const fullPhoto = photo && !list;
  const categories = recipe.categories ?? [];
  const details = [
    recipe.preparation_time ? recipe.preparation_time + ' דק׳ הכנה' : '',
    recipe.cooking_time ? recipe.cooking_time + ' דק׳ בישול' : '',
    recipe.difficulty ? difficulty[recipe.difficulty] : ''
  ].filter(Boolean);

  return (
    <article className={'group relative ' + (list ? styles.listRow : styles.card)}>
      <button type="button" onClick={onClick} aria-label={title} aria-haspopup="dialog"
        className={'flex w-full h-full overflow-hidden rounded-2xl text-right focus-visible:ring-2 focus-visible:ring-primary-900 ' +
          (fullPhoto ? 'flex-col' : 'items-center gap-3 p-3 pl-14')}>
        {photo ? (
          <span className={'relative overflow-hidden shrink-0 ' + (list ? 'w-16 h-16 rounded-xl' : 'w-full aspect-[16/9]')}>
            <Image src={photo} alt="" fill onError={() => setFailedImage(photo)}
              sizes={list ? '64px' : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'}
              className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
          </span>
        ) : !list && (
          <span className={styles.sketch}>
            <DishSketch title={title} />
          </span>
        )}
        <span className={'flex flex-col min-w-0 gap-2 ' + (fullPhoto ? 'p-4' : 'py-1')}>
          <span className={styles.title + ' line-clamp-2 font-medium text-lg leading-snug group-hover:text-primary-900'}>{title}</span>
          {categories.length > 0 && (
            <span className="flex flex-wrap gap-1 text-xs text-primary-900">
              {categories.slice(0, 3).map(category =>
                <span key={category} className={styles.category}>{category}</span>)}
              {categories.length > 3 && <span className="py-1" dir="ltr">+{categories.length - 3}</span>}
            </span>
          )}
          {!!details.length && <span className="text-sm text-secondary-700">{details.join(' · ')}</span>}
        </span>
      </button>
      <div className={'absolute left-2 rounded-full ' + (fullPhoto ? 'top-2 shadow-md bg-white' : 'top-1/2 -translate-y-1/2')}>
        <FavoriteButton id={recipe.telegram_id} title={title} />
      </div>
    </article>
  );
}
