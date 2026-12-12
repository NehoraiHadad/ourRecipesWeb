import RecipeList, { type CollectionProps } from './RecipeList';

export default function RecipeGrid(props: CollectionProps) {
  return <RecipeList {...props} grid />;
}
