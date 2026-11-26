import { expect, test } from "@playwright/test"

import { mockTeacherFlowApis } from "../teacher/helpers"

test("service worker, précache, coupure réseau réelle (professeur)", async ({ page, context }) => {
  const out: Record<string, unknown> = {}
  // Les requêtes d'une page contrôlée par un service worker ne passent plus par page.route : on route au niveau du contexte.
  const contextRouted = new Proxy(page, { get: (target, key) => (key === "route" ? context.route.bind(context) : Reflect.get(target, key)) }) as typeof page
  // Filet : toute route d'API non simulée répond 404 (une réponse HTTP, même d'erreur, prouve que le serveur répond) (enregistré en premier, donc évalué en dernier) ; sans lui, les appels non simulés échouent en ERR_NAME_NOT_RESOLVED et le serveur est jugé injoignable.
  await context.route("**/api/v1/**", (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "non simulé", code: "NOT_FOUND", statusCode: 404 }) }))
  await mockTeacherFlowApis(contextRouted)
  await page.goto("/login")
  // L'API simulée répond à /auth/refresh : la session est restaurée et la page redirige vers le tableau de bord ; sinon on se connecte.
  await Promise.race([page.waitForURL(/\/dashboard/, { timeout: 30_000 }), page.getByLabel("Identifiant").waitFor({ timeout: 30_000 })])
  if (!/\/dashboard/.test(page.url())) {
    await page.getByLabel("Identifiant").fill("prof.e2e@test.invalid")
    await page.getByLabel("Mot de passe", { exact: true }).fill("mot-de-passe-factice-e2e")
    await page.getByRole("button", { name: "Se connecter" }).click()
  }
  await expect(page).toHaveURL(/\/dashboard/)

  // 1. Service worker actif et contrôleur après rechargement.
  out.swReady = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    return { scope: reg.scope, state: reg.active?.state, script: reg.active?.scriptURL }
  })
  await page.reload()
  await page.waitForLoadState("domcontentloaded")
  out.controllerAfterReload = await page.evaluate(() => !!navigator.serviceWorker.controller)

  // 2. Contenu des caches : combien d'entrées, aucune réponse d'API.
  out.caches = await page.evaluate(async () => {
    const result: Record<string, { entries: number; apiEntries: number }> = {}
    for (const key of await caches.keys()) {
      const reqs = await (await caches.open(key)).keys()
      result[key] = { entries: reqs.length, apiEntries: reqs.filter((r) => r.url.includes("/api/")).length }
    }
    return result
  })
  const online = await page.locator("body").innerText()
  out.onlineHasGreeting = /Bonjour/.test(online)

  // 3. Coupure réseau RÉELLE du contexte : rechargement de la page.
  await context.setOffline(true)
  await page.reload({ waitUntil: "domcontentloaded" }).catch((e: Error) => { out.reloadError = String(e).slice(0, 160) })
  await page.waitForTimeout(3000)
  const offlineText = await page.locator("body").innerText().catch(() => "")
  out.offlineReload = { url: page.url(), shell: offlineText.length > 50, greeting: /Bonjour/.test(offlineText), banner: /Hors ligne/.test(offlineText), head: offlineText.slice(0, 140).replace(/\s+/g, " ") }

  // 4. Navigation directe vers une autre route, toujours hors ligne (secours de navigation du service worker).
  const nav = await page.goto("/attendance", { waitUntil: "domcontentloaded" }).catch((e: Error) => { out.gotoError = String(e).slice(0, 160); return null })
  await page.waitForTimeout(3000)
  const planText = await page.locator("body").innerText().catch(() => "")
  out.offlineGotoAttendance = { status: nav?.status() ?? null, fromServiceWorker: nav?.fromServiceWorker() ?? null, shell: planText.length > 50, url: page.url(), head: planText.slice(0, 140).replace(/\s+/g, " ") }

  // 5. Retour du réseau : le bandeau disparaît-il tout seul ? (interrogation pendant 20 s, requêtes d'API observées)
  const apiRequests: string[] = []
  const failed: string[] = []
  context.on("requestfailed", (r) => failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`))
  const consoleErrors: string[] = []
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 140)) })
  context.on("request", (r) => { if (r.url().includes("/api/v1/")) apiRequests.push(new URL(r.url()).pathname) })
  await context.setOffline(false)
  const timeline: Array<{ t: number; banner: boolean; onLine: boolean }> = []
  for (let t = 0; t <= 20; t += 2) {
    const text = await page.locator("body").innerText().catch(() => "")
    timeline.push({ t, banner: /Hors ligne/.test(text), onLine: await page.evaluate(() => navigator.onLine) })
    await page.waitForTimeout(2000)
  }
  out.reconnectTimeline = timeline.filter((_, i) => i % 2 === 0 || i === timeline.length - 1)
  out.apiRequestsAfterReconnect = apiRequests.slice(0, 12)
  // 5 bis. Une navigation dans l'application (clic sur « Notes ») déclenche des requêtes : le bandeau tombe-t-il alors ?
  await page.getByRole("link", { name: "Notes" }).first().click().catch(() => undefined)
  await page.waitForTimeout(4000)
  out.afterNavigation = { url: page.url(), banner: /Hors ligne/.test(await page.locator("body").innerText().catch(() => "")), api: apiRequests.length }
  // 5 ter. Rechargement complet une fois le réseau revenu : les requêtes repartent, le bandeau tombe-t-il ?
  await page.reload({ waitUntil: "domcontentloaded" })
  await page.waitForTimeout(5000)
  out.afterReloadOnline = { banner: /Hors ligne/.test(await page.locator("body").innerText().catch(() => "")), api: apiRequests.length, sample: apiRequests.slice(0, 6) }

  out.failed = failed.slice(0, 10)
  out.consoleErrors = consoleErrors.slice(0, 6)
  out.finalState = await page.evaluate(() => ({ onLine: navigator.onLine, controller: !!navigator.serviceWorker.controller, bannerEl: [...document.querySelectorAll("*")].filter((e) => e.children.length === 0 && /Hors ligne/.test(e.textContent ?? "")).map((e) => e.className.toString().slice(0, 60)).slice(0, 3) }))
  console.log("U7-SW-RESULT " + JSON.stringify(out))
    expect(out.controllerAfterReload).toBe(true)
  expect((out.offlineReload as { shell: boolean }).shell).toBe(true)
})
