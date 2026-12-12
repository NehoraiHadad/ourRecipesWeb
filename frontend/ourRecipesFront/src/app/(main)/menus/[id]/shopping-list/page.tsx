'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuthContext } from '@/context/AuthContext';
import ShoppingListDisplay from '@/components/ShoppingListDisplay';
import Spinner from '@/components/ui/Spinner';

export default function ShoppingListPage() {
  const { authState } = useAuthContext();
  const { id } = useParams();
  const menuId = /^\d+$/.test(String(id)) ? Number(id) : NaN;
  if (authState.isLoading) return <Spinner message="טוענים רשימה…" />;
  if (!authState.user || !menuId || menuId > 2147483647) {
    return <div role="alert" className="text-center p-8">
      <p>{authState.user ? 'קישור לא תקין לתפריט' : 'דרושה כניסה לצפייה ברשימה'}</p>
      <Link className="underline" href={authState.user ? '/menus' : '/login'}>
        {authState.user ? 'חזרה לתפריטים' : 'כניסה לחשבון'}
      </Link>
    </div>;
  }
  const owner = String(authState.user.id);
  return <ShoppingListDisplay key={owner + ':' + menuId} menuId={menuId} owner={owner} />;
}
