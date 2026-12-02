import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react"

export type Theme = "light" | "dark" | "system"
export type ResolvedTheme = "light" | "dark"

export interface ThemeContextValue {
  theme: Theme
  resolvedTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
}

/** Thème choisi par l'utilisateur ; rien n'y est écrit tant qu'il n'a rien choisi. */
export const THEME_STORAGE_KEY = "ivoiredu-theme"
/**
 * Ancienne clé : l'application y écrivait « system » sans choix de l'utilisateur. Seuls « light » et
 * « dark » y sont donc un vrai choix. Même lecture dans le script de thème d'index.html.
 */
export const LEGACY_THEME_STORAGE_KEY = "edutrack-theme"
const DEFAULT_THEME: Theme = "light"
const SYSTEM_THEME_QUERY = "(prefers-color-scheme: dark)"

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark" || value === "system"
}

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return DEFAULT_THEME
  try {
    const chosen = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (isTheme(chosen)) return chosen
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY)
    return legacy === "light" || legacy === "dark" ? legacy : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") {
    return "light"
  }

  return window.matchMedia(SYSTEM_THEME_QUERY).matches ? "dark" : "light"
}

function resolveTheme(theme: Theme): ResolvedTheme {
  return theme === "system" ? getSystemTheme() : theme
}

function applyThemeClass(resolvedTheme: ResolvedTheme): void {
  document.documentElement.classList.toggle("dark", resolvedTheme === "dark")
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme)
  const setTheme = useCallback((next: Theme) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Stockage indisponible : le thème s'applique pour cette ouverture seulement.
    }
    setThemeState(next)
  }, [])
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(theme))

  useEffect(() => {
    const nextResolvedTheme = resolveTheme(theme)
    setResolvedTheme(nextResolvedTheme)
    applyThemeClass(nextResolvedTheme)
  }, [theme])

  useEffect(() => {
    const mediaQuery = window.matchMedia(SYSTEM_THEME_QUERY)

    const handleSystemThemeChange = () => {
      if (theme !== "system") {
        return
      }

      const nextResolvedTheme = mediaQuery.matches ? "dark" : "light"
      setResolvedTheme(nextResolvedTheme)
      applyThemeClass(nextResolvedTheme)
    }

    mediaQuery.addEventListener("change", handleSystemThemeChange)
    return () => mediaQuery.removeEventListener("change", handleSystemThemeChange)
  }, [theme])

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
    }),
    [theme, resolvedTheme, setTheme]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
