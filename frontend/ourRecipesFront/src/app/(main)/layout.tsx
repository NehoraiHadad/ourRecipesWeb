import { Header } from '@/components/layout/Header'

export default function MainLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col h-screen h-dvh">
      <Header />
      <main id="main-content" tabIndex={-1} className="outline-none min-h-0 flex-1 w-full overflow-y-auto overflow-x-hidden">
        {children}
      </main>
    </div>
  )
}
