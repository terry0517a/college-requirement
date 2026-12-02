const BOT_RE = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|curl|wget|python|httpclient|scrapy/i

export function isBot(ua: string): boolean {
  return ua === '' || BOT_RE.test(ua)
}
