import { readFileSync } from "node:fs"
import path from "node:path"
import { act, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it } from "vitest"

import { useTheme } from "@/shared/hooks/useTheme"
import { LEGACY_THEME_STORAGE_KEY, THEME_STORAGE_KEY, ThemeProvider } from "@/shared/providers/ThemeProvider"

const html = readFileSync(path.resolve(__dirname, "../../../../index.html"), "utf8")
const themeScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1] ?? "").find((code) => code.includes(THEME_STORAGE_KEY)) ?? ""

/** Appareil réglé en sombre : sans choix de l'utilisateur, l'application doit rester claire. */
const darkSystem = () => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }),
  })
}

const render = () => renderHook(() => useTheme(), { wrapper: ({ children }: { children: ReactNode }) => <ThemeProvider>{children}</ThemeProvider> })

const bootScriptIsDark = (): boolean => {
  document.documentElement.classList.remove("dark")
  new Function(themeScript)()
  return document.documentElement.classList.contains("dark")
}

describe("thème par défaut", () => {
  beforeEach(() => {
    localStorage.clear()
    darkSystem()
    document.documentElement.classList.remove("dark")
  })

  it("clair sans choix, même sur un appareil en sombre, et rien n’est mémorisé", () => {
    const { result } = render()
    expect(result.current.theme).toBe("light")
    expect(document.documentElement.classList.contains("dark")).toBe(false)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
    expect(bootScriptIsDark()).toBe(false)
  })

  it("un « system » écrit automatiquement par l’ancienne version redevient clair", () => {
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "system")
    expect(render().result.current.theme).toBe("light")
    expect(bootScriptIsDark()).toBe(false)
  })

  it("un ancien choix sombre est conservé", () => {
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "dark")
    expect(render().result.current.theme).toBe("dark")
    expect(bootScriptIsDark()).toBe(true)
  })

  it("le choix « Auto » est mémorisé et suit l’appareil", () => {
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "dark")
    const { result } = render()
    act(() => result.current.setTheme("system"))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("system")
    expect(render().result.current.theme).toBe("system")
    expect(bootScriptIsDark()).toBe(true)
  })

  it("le choix clair l’emporte sur l’ancienne clé", () => {
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, "dark")
    localStorage.setItem(THEME_STORAGE_KEY, "light")
    expect(render().result.current.theme).toBe("light")
    expect(bootScriptIsDark()).toBe(false)
  })
})
