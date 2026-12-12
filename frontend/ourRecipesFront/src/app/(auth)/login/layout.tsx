export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <main className="h-screen h-dvh overflow-y-auto bg-gradient-to-b from-secondary-50 to-secondary-100">
      <div className="min-h-full flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          {children}
        </div>
      </div>
    </main>
  )
} 