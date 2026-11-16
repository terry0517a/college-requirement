import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale } from '@/i18n/config'
import { getDictionary } from '@/i18n/dictionaries'
import ResultsView from '@/components/ResultsView'

export async function generateMetadata({ params }: PageProps<'/[locale]/results'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  return {
    title: (await getDictionary(locale)).results.title,
    alternates: { languages: { 'zh-Hant-TW': '/zh/results', en: '/en/results' } },
  }
}

export default async function ResultsPage({ params }: PageProps<'/[locale]/results'>) {
  const { locale } = await params
  if (!hasLocale(locale)) notFound()
  const dict = await getDictionary(locale)
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{dict.results.title}</h1>
      <p className="text-sm text-subtle">{dict.results.note}</p>
      <ResultsView locale={locale} fit={dict.fit} t={dict.results} />
    </div>
  )
}
