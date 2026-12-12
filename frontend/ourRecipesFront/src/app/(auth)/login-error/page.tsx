import Link from "next/link";

export default function LoginErrorPage() {
  return (
    <main className="h-screen h-dvh overflow-y-auto flex items-center justify-center bg-secondary-50 px-4">
      <div className="max-w-md w-full space-y-8 bg-white p-6 rounded-xl shadow-warm">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-secondary-900">שגיאה בהתחברות</h1>
          <p className="mt-2 text-secondary-700">
            הכניסה לא הושלמה. בדקו את החיבור לרשת ונסו שוב, או המשיכו כאורח כדי לעיין במתכונים.
          </p>
        </div>
        <div className="space-y-4">
          <Link 
            href="/login"
            className="w-full flex items-center min-h-11 justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-primary-900 hover:bg-[#095e51] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
          >
            חזור לדף ההתחברות
          </Link>
        </div>
      </div>
    </main>
  );
} 