import type { Metadata } from 'next'
import '../globals.css'

export const metadata: Metadata = {
  title: '後台',
  robots: { index: false, follow: false },
}

// No auth here: the login page uses this layout too. Every page and action calls
// requireAdmin() itself, and logged-in pages wrap their content in <AdminShell>.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="flex min-h-screen flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      </body>
    </html>
  )
}
