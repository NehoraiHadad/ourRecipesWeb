import { redirect } from 'next/navigation';

export default function RecipeShortLinkPage({ params }: { params: { id: string } }) {
  redirect(`/recipe/${encodeURIComponent(params.id)}`);
}
