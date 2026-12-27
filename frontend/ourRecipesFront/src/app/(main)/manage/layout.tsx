"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../hooks/useAuth";
import Spinner from "@/components/ui/Spinner";

export default function ManageLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, canEdit, isLoading } = useAuth("/", false);

  useEffect(() => {
    if (!isLoading && isAuthenticated && !canEdit) {
      router.replace("/");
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

  return children;
}
