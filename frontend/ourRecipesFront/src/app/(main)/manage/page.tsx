"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../hooks/useAuth";
import RecipeManagement from "../../../components/RecipeManagement";
import Spinner from "@/components/ui/Spinner";

export default function ManagePage() {
  const router = useRouter();
  const { isAuthenticated, canEdit, isLoading } = useAuth("/", false);

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !canEdit)) {
      router.push("/");
    }
  }, [isAuthenticated, canEdit, isLoading, router]);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner message="מאמת הרשאות..." />
      </div>
    );
  }

  if (!isAuthenticated || !canEdit) {
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner message="חוזר לדף הבית..." />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b bg-white">
        <h1 className="text-xl font-bold">ניהול מתכונים</h1>
      </div>
      <div className="flex-1 overflow-hidden">
        <RecipeManagement />
      </div>
    </div>
  );
}
