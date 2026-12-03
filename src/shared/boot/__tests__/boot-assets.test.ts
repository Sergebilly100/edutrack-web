import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { UNREACHABLE_ILLUSTRATION } from "@/shared/boot/BootUnreachableScreen"

const root = path.resolve(__dirname, "../../../..")
const read = (file: string) => readFileSync(path.join(root, file), "utf8")
const publicFile = (url: string) => path.join(root, "public", url)

describe("fichiers de l’ouverture", () => {
  const html = read("index.html")
  const inlineStyle = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""
  const shell = html.slice(html.indexOf('<div id="boot">'), html.indexOf('<div id="root"></div>'))

  it("index.html porte la coque, mise en forme sans la feuille de l’application", () => {
    for (const id of ["boot", "boot-status", "boot-hint"]) expect(shell).toContain(`id="${id}"`)
    // Aucune classe utilitaire : chaque classe de la coque est définie dans le style en ligne,
    // sinon la coque s'afficherait brute avant l'arrivée de la feuille de styles.
    const classes = [...shell.matchAll(/class="([^"]+)"/g)].flatMap((match) => (match[1] ?? "").split(" "))
    expect(classes.length).toBeGreaterThan(0)
    for (const name of classes) expect(inlineStyle).toContain(`.${name}`)
    for (const selector of ["#boot {", "#boot svg", "#boot-hint", "#boot-status"]) expect(inlineStyle).toContain(selector)
  })

  it("les couleurs de repli de la coque suivent les tokens du thème", () => {
    const css = read("src/index.css")
    const values = (token: string) => [...css.matchAll(new RegExp(`--${token}: ([^;]+);`, "g"))].map((match) => match[1])
    for (const token of ["background", "foreground", "muted-foreground"]) {
      // Les deux premières déclarations sont celles du thème clair puis du thème sombre.
      for (const value of values(token).slice(0, 2)) expect(inlineStyle).toContain(`var(--${token}, ${value})`)
    }
    expect(css).toMatch(/@media \(max-width: 480px\) \{\s*html \{\s*font-size: 90%;/)
    expect(inlineStyle).toContain("@media (max-width: 480px) { html { font-size: 90%; } }")
  })

  it("aucun script en ligne : la CSP du site (default.conf) n’autorise que les scripts servis par le site", () => {
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)]
    expect(inlineScripts).toHaveLength(0)
    expect(html).toContain('<script src="/boot-head.js"></script>')
    expect(existsSync(publicFile("/boot-head.js"))).toBe(true)
    // Script synchrone placé dans <head> : thème et manifeste posés avant le premier affichage.
    expect(html.indexOf('src="/boot-head.js"')).toBeLessThan(html.indexOf("</head>"))
  })

  it("réduire les animations : le logo est immobile, sans délai", () => {
    expect(inlineStyle).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.boot-tile, \.boot-draw, \.boot-bar, \.boot-text \{ animation: none; \}/)
  })

  it("l’icône iOS, les icônes maskable et l’illustration existent et restent légères", () => {
    expect(existsSync(publicFile("/apple-touch-icon.png"))).toBe(true)
    for (const name of ["manifest", "manifest-parent", "manifest-teacher"]) {
      const manifest = JSON.parse(read(`public/${name}.webmanifest`)) as { icons: { src: string; purpose: string }[] }
      const maskable = manifest.icons.filter((icon) => icon.purpose === "maskable")
      expect(maskable).toHaveLength(1)
      expect(maskable[0]?.src).toBe("/icons/icon-maskable-512.png")
      expect(existsSync(publicFile(maskable[0]?.src ?? ""))).toBe(true)
    }
    expect(statSync(publicFile(UNREACHABLE_ILLUSTRATION)).size).toBeLessThan(60 * 1024)
    expect(read("vite.config.ts")).toContain('"illustrations/*.webp"')
  })
})
