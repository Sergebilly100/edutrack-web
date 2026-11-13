#!/usr/bin/env node
// Audit T11 : accessibilité (axe-core, WCAG 2.1 A/AA) et zones tactiles (< 48 px, règle n° 17)
// mesurées dans Chromium (Pixel 5) sur des écrans réels.
// Usage : AXE_PATH=<chemin>/axe.min.js node scripts/audit/a11y-touch.mjs <base> <login:motdepasse:espace> <chemin>...
//   espace = staff (/login) ou parent (/parent/login) ; « - » pour une page publique.
import { readFileSync } from 'node:fs'
import { chromium, devices } from '@playwright/test'

const [base, credentials, ...paths] = process.argv.slice(2)
const axeSource = readFileSync(process.env.AXE_PATH, 'utf8')
const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['Pixel 5'], serviceWorkers: 'block', locale: 'fr-FR' })
const page = await context.newPage()

if (credentials !== '-') {
  const [login, password, space] = credentials.split(':')
  await page.goto(`${base}${space === 'parent' ? '/parent/login' : '/login'}`)
  await page.locator('input:not([type=password])').first().fill(login)
  await page.locator('input[type=password]').first().fill(password)
  await page.locator('button[type=submit]').first().click()
  await page.waitForURL((u) => !/\/login$/.test(u.pathname), { timeout: 30_000 })
}

for (const path of paths) {
  await page.goto(`${base}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.addScriptTag({ content: axeSource })
  const axe = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
    return result.violations.map((v) => ({
      id: v.id, impact: v.impact, nodes: v.nodes.length, example: v.nodes[0]?.target?.join(' '),
      // Contraste : couleurs et rapport mesurés, pour corriger au bon endroit.
      details: v.id === 'color-contrast'
        ? v.nodes.slice(0, 8).map((n) => ({ target: n.target.join(' '), text: n.html.replace(/<[^>]+>/g, '').trim().slice(0, 40), ...(n.any[0]?.data ?? {}) }))
        : undefined,
    }))
  })
  const touch = await page.evaluate(() => {
    const selector = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=checkbox], [role=combobox], [role=switch], [role=radio], [role=menuitem]'
    const coarse = matchMedia('(pointer: coarse)').matches
    const items = [...document.querySelectorAll(selector)].filter((el) => {
      const r = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
    })
    const sizes = items.map((el) => {
      const r = el.getBoundingClientRect()
      // Zone de toucher agrandie par un pseudo-élément (cases à cocher, interrupteurs).
      const after = getComputedStyle(el, '::after')
      const hitW = after.content !== 'none' && after.position === 'absolute' ? Math.max(r.width, parseFloat(after.width) || 0) : r.width
      const hitH = after.content !== 'none' && after.position === 'absolute' ? Math.max(r.height, parseFloat(after.height) || 0) : r.height
      return { min: Math.min(hitW, hitH), label: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40), h: Math.round(r.height), w: Math.round(r.width) }
    })
    return {
      coarse,
      total: sizes.length,
      under48: sizes.filter((s) => s.min < 48).length,
      under40: sizes.filter((s) => s.min < 40).length,
      under24: sizes.filter((s) => s.min < 24).length,
      examples: sizes.filter((s) => s.min < 40).slice(0, 6).map((s) => `${s.label} (${s.w}×${s.h})`),
    }
  })
  const actualPath = new URL(page.url()).pathname
  console.log(JSON.stringify({ path, actualPath, axe, touch }))
}
await browser.close()
