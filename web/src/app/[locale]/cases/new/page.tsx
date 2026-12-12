import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import CaseForm from '@/components/CaseForm'
import { submissionsAvailable } from '@/lib/cases/submit'
import type { Locale } from '@/i18n/config'

export async function generateMetadata({ params }: PageProps<'/[locale]/cases/new'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  return {
    title: (await getDictionary(locale)).caseForm.title,
    alternates: { languages: { 'zh-Hant-TW': '/zh/cases/new', en: '/en/cases/new' } },
  }
}

// Only the form-or-notice part is decided at request time (env is not known at build
// time); the heading and the rest of the page stay static. ?school= is read by the
// form in the browser.
async function FormOrNotice({ locale }: { locale: Locale }) {
  await connection()
  const dict = await getDictionary(locale)
  if (!submissionsAvailable()) {
    return (
      <p role="status" className="rounded border border-line p-3">
        {dict.caseForm.unavailable}
      </p>
    )
  }
  return <CaseForm locale={locale} t={dict.caseForm} c={dict.cases} />
}

export default async function NewCasePage({ params }: PageProps<'/[locale]/cases/new'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">{dict.caseForm.title}</h1>
        <p className="text-subtle">{dict.caseForm.intro}</p>
      </div>
      <Suspense fallback={null}>
        <FormOrNotice locale={locale} />
      </Suspense>
    </div>
  )
}
