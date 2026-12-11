import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import LanguageSwitch from './LanguageSwitch'
import RegionSelect from './RegionSelect'

export default function SiteHeader({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href={`/${locale}`} className="font-semibold">
          {dict.site.name}
        </Link>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/${locale}/explore`} prefetch={false}>{dict.nav.explore}</Link>
          <Link href={`/${locale}/compare`} prefetch={false}>{dict.nav.compare}</Link>
          <Link href={`/${locale}/cases`} prefetch={false}>{dict.nav.cases}</Link>
          <Link href={`/${locale}/profile`} prefetch={false}>{dict.nav.profile}</Link>
          <Link href={`/${locale}/results`} prefetch={false}>{dict.nav.results}</Link>
          <Link href={`/${locale}/about`} prefetch={false}>{dict.nav.about}</Link>
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <RegionSelect locale={locale} labels={dict.region} />
          <LanguageSwitch locale={locale} label={dict.lang.switchTo} />
        </div>
      </div>
    </header>
  )
}
