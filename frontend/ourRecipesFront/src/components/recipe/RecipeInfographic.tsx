import { AI_TIMEOUT, aiErrorMessage } from '@/services/aiFeedback';
import Image from 'next/image';
import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiService } from '@/services/apiService';

interface RecipeInfographicProps {
  recipeContent: string;
  title: string;
}

export default function RecipeInfographic(props: RecipeInfographicProps) {
  // Do not display a previous generation after navigating or restoring an edit.
  return <RecipeCard key={props.recipeContent} {...props} />;
}

function RecipeCard({ recipeContent, title }: RecipeInfographicProps) {
  const [image, setImage] = useState<{ url: string; download: string } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    if (isGenerating || !recipeContent.trim()) return;
    setIsGenerating(true);
    setError('');
    try {
      const response = await apiService.post<{ data: { image_url: string } }>(
        '/api/recipes/generate-infographic', { recipeContent }, { timeout: AI_TIMEOUT.image }
      );
      const url = response?.data?.image_url;
      if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('Missing image');
      // Vercel Blob requires download=1 for cross-origin downloads.
      const download = new URL(url);
      download.searchParams.set('download', '1');
      setImage({ url, download: download.href });
    } catch (reason) {
      setError(aiErrorMessage(reason, 'לא הצלחנו ליצור אינפוגרפיקה. אפשר לנסות שוב בעוד רגע.'));
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <section className="space-y-3 text-center" aria-label="אינפוגרפיקה למתכון">
      <Button type="button" onClick={generate} isLoading={isGenerating} disabled={!recipeContent.trim()}>
        {image ? 'יצירת אינפוגרפיקה חדשה' : 'צור אינפוגרפיקה'}
      </Button>
      <p role="status" className="text-sm text-primary-900 empty:hidden">
        {isGenerating ? 'מכינים את האינפוגרפיקה. התהליך עשוי להימשך כמה דקות.' : image && !error ? 'האינפוגרפיקה מוכנה' : ''}
      </p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {image && (
        <figure key={image.url} className="surface-enter rounded-xl bg-primary-50 p-3 space-y-3">
          <figcaption className="text-sm text-secondary-800">
            התמונה נוצרה בבינה מלאכותית. לפני הבישול כדאי לבדוק כמויות וזמני הכנה מול המתכון המקורי.
          </figcaption>
          <a href={image.url} target="_blank" rel="noopener noreferrer"
            className="block rounded-lg focus-visible:ring-2 focus-visible:ring-primary-900"
            aria-label="פתיחת האינפוגרפיקה בגודל מלא בלשונית חדשה">
            <Image unoptimized width={900} height={1350} src={image.url}
              alt={'אינפוגרפיקה למתכון ' + title} className="w-full h-auto rounded-lg shadow-sm" />
          </a>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a href={image.download} download className="px-4 py-3 rounded-lg bg-primary-900 text-white">
              הורדת התמונה
            </a>
            <Button type="button" variant="ghost" disabled={isGenerating} onClick={() => {
              setImage(null);
              setError('');
            }}>סגירה</Button>
          </div>
        </figure>
      )}
    </section>
  );
}
