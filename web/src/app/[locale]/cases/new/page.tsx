import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import CaseForm from '@/components/CaseForm'

export async function generateMetadata({ params }: PageProps<'/[locale]/cases/new'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  return {
    title: (await getDictionary(locale)).caseForm.title,
    alternates: { languages: { 'zh-Hant-TW': '/zh/cases/new', en: '/en/cases/new' } },
  }
}

// Fully static: ?school= is read by the form in the browser.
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
      <CaseForm locale={locale} t={dict.caseForm} c={dict.cases} />
    </div>
  )
}
