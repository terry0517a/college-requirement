'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

export default function VisitBeacon() {
  const pathname = usePathname()
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    const body = JSON.stringify({ path: pathname })
    try {
      if (typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon('/api/visit', new Blob([body], { type: 'application/json' }))
      } else {
        void fetch('/api/visit', {
          method: 'POST',
          body,
          headers: { 'content-type': 'application/json' },
          keepalive: true,
        }).catch(() => {})
      }
    } catch {
      // statistics must never affect the page
    }
  }, [pathname])
  return null
}
