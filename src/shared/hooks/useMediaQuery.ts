import { useSyncExternalStore } from "react"

/**
 * Lit une requête média (ex. « (min-width: 768px) »).
 * Sans `matchMedia` (tests, anciens navigateurs), retourne `fallback`.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined
      const media = window.matchMedia(query)
      media.addEventListener("change", onChange)
      return () => media.removeEventListener("change", onChange)
    },
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(query).matches : fallback,
    () => fallback,
  )
}
