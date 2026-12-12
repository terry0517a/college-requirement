import type { MetadataRoute } from 'next'
import { locales } from '@/i18n/config'
import { listCaseIdsForSitemapCached, listProgramIdsForPrerender, listSchoolIdsForPrerender } from '@/lib/data'
import { SITE_URL } from '@/lib/site-url'

// Stays under the 50,000-URL limit of one sitemap file:
// 2 locales x (5 static + schools + programs + cases) = 2 x (5 + 5000 + 15000 + 5000) = 50,010 at
// most, so programs are capped at 14,995 to keep the worst case at exactly 50,000.
const MAX_SCHOOLS = 5000
const MAX_PROGRAMS = 14995
const MAX_CASES = 5000

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [schoolIds, programIds, caseIds] = await Promise.all([
    listSchoolIdsForPrerender(MAX_SCHOOLS, false),
    listProgramIdsForPrerender(MAX_PROGRAMS, false),
    listCaseIdsForSitemapCached(MAX_CASES),
  ])
  const paths = [
    '',
    '/explore',
    '/compare',
    '/cases',
    '/about',
    ...schoolIds.map((id) => `/schools/${id}`),
    ...programIds.map((id) => `/programs/${id}`),
    ...caseIds.map((id) => `/cases/${id}`),
  ]
  return paths.flatMap((path) =>
    locales.map((locale) => ({
      url: `${SITE_URL}/${locale}${path}`,
      alternates: {
        languages: {
          'zh-Hant-TW': `${SITE_URL}/zh${path}`,
          en: `${SITE_URL}/en${path}`,
        },
      },
    })),
  )
}
