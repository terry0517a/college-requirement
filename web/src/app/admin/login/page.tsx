import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { isAdmin } from '@/lib/admin/guard'
import LoginForm from './LoginForm'

async function Gate() {
  if (await isAdmin()) redirect('/admin/usage')
  return <LoginForm />
}

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">後台登入</h1>
      <Suspense fallback={null}>
        <Gate />
      </Suspense>
    </>
  )
}
