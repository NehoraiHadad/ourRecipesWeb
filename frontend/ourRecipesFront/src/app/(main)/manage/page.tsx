"use client";

import Link from "next/link";
import { useEffect, useState } from 'react';
import { apiService } from '@/services/apiService';
import RecipeManagement from "@/components/RecipeManagement";
import { SparklesIcon } from "@/components/ui/icons";

export default function ManagePage() {
  const [alerts, setAlerts] = useState(0);
  useEffect(() => {
    let mounted = true;
    apiService.get<{ data: { affected: number } }>('/api/manage/ai/models', { timeout: 20000 })
      .then(({ data }) => { if (mounted) setAlerts(data.affected); })
      .catch(() => { /* The full dashboard reports discovery problems. */ });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b bg-white">
        <h1 className="text-xl font-bold">ניהול מתכונים</h1>
        <Link href="/manage/ai" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-50 px-3 font-medium text-primary-900 hover:bg-primary-100">
          <SparklesIcon size="sm" /> מרכז AI
          {alerts > 0 && <span className="rounded-lg bg-amber-100 px-2 py-1 text-sm text-amber-950">
            התראות תמיכה ({alerts})
          </span>}
        </Link>
      </div>
      <div className="flex-1 overflow-hidden">
        <RecipeManagement />
      </div>
    </div>
  );
}
