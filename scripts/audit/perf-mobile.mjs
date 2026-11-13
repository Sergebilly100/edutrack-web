#!/usr/bin/env node
// Audit T11 : chargement d'une page en conditions mobiles (Chromium de Playwright, CDP).
// Profil par défaut : « 3G rapide » de Lighthouse (1,6 Mbit/s, 150 ms RTT) et processeur ×4.
// Usage : node scripts/audit/perf-mobile.mjs <url> [runs=3]
//   PERF_API=http://127.0.0.1:3998  → relaie /api/v1 vers cette API (build « même domaine »)
//   PERF_LOGIN=identifiant:motdepasse:/attendance → connecte puis mesure la page indiquée
import { chromium, devices } from '@playwright/test'

const url = process.argv[2]
const runs = Number(process.argv[3] ?? 3)
if (!url) { console.error('usage : perf-mobile.mjs <url> [runs]'); process.exit(1) }
const api = process.env.PERF_API
const network = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }

const measure = async (browser) => {
  const context = await browser.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block' })
  if (api) {
    await context.route('**/api/v1/**', async (route) => {
      const target = new URL(route.request().url())
      const response = await route.fetch({ url: `${api}${target.pathname}${target.search}` })
      await route.fulfill({ response })
    })
  }
  const page = await context.newPage()
  let target = url
  if (process.env.PERF_LOGIN) {
    const [login, password, next] = process.env.PERF_LOGIN.split(':')
    await page.goto(new URL('/login', url).toString())
    await page.locator('input:not([type=password])').first().fill(login)
    await page.locator('input[type=password]').first().fill(password)
    await page.locator('button[type=submit]').first().click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 })
    target = new URL(next, url).toString()
    await page.goto('about:blank')
  }
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', network)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  let bytes = 0
  cdp.on('Network.loadingFinished', (event) => { bytes += event.encodedDataLength })
  await page.addInitScript(() => {
    window.__lcp = 0
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
  })
  const t0 = Date.now()
  await page.goto(target, { waitUntil: 'networkidle', timeout: 120_000 })
  const wall = Date.now() - t0
  const metrics = await page.evaluate(() => ({
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
    lcp: window.__lcp,
    heap: performance.memory?.usedJSHeapSize ?? 0,
    path: location.pathname,
  }))
  const longTasks = (await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }))).metrics
  await context.close()
  return { ...metrics, wall, kb: Math.round(bytes / 1024), scriptMs: Math.round((longTasks.find((m) => m.name === 'ScriptDuration')?.value ?? 0) * 1000) }
}

const browser = await chromium.launch()
const results = []
for (let i = 0; i < runs; i += 1) results.push(await measure(browser))
await browser.close()
const median = (key) => [...results.map((r) => r[key])].sort((a, b) => a - b)[Math.floor(results.length / 2)]
console.log(JSON.stringify({ url, page: results[0].path, runs, fcpMs: Math.round(median('fcp')), lcpMs: Math.round(median('lcp')), networkIdleMs: median('wall'), transferredKiB: median('kb'), heapMiB: Math.round(median('heap') / 1048576) }))
