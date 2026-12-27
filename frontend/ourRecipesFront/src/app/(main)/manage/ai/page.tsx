import Link from 'next/link';
import AiControlCenter from '@/components/management/ai/AiControlCenter';
import { ArrowLeftIcon } from '@/components/ui/icons';

export const metadata = { title: 'מרכז הבקרה של ה־AI | המתכונים שלנו' };

export default function ManageAiPage() {
  return (
    <div dir="rtl" className="mx-auto max-w-5xl px-3 pb-12 pt-2 font-sans text-secondary-800 sm:px-6 sm:pt-4">
      <Link href="/manage" className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-medium text-primary-900 hover:underline">
        <ArrowLeftIcon size="sm" className="rotate-180" /> ניהול מתכונים
      </Link>
      <h1 className="mb-5 text-2xl font-bold sm:text-3xl">מרכז הבקרה של ה־AI</h1>
      <AiControlCenter />
    </div>
  );
}
