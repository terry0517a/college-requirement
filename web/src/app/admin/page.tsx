import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'

async function Gate() {
  await requireAdmin()
  return redirect('/admin/usage')
}

export default function AdminIndex() {
  return (
    <Suspense fallback={null}>
      <Gate />
    </Suspense>
  )
}
