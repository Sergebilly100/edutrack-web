import { useEffect, useState } from "react"

import type { AidePage } from "./aide.types"

let cache: AidePage[] | null = null
let pending: Promise<AidePage[]> | null = null

/**
 * Le contenu de l'aide (≈ 36 Ko gzip) n'est pas dans le chargement initial (F2-U8-05) : il est
 * importé une fois, après le premier affichage, puis gardé en mémoire.
 */
export function loadAidePages(): Promise<AidePage[]> {
  if (cache) return Promise.resolve(cache)
  pending ??= import("./aide-pages").then((module) => {
    cache = module.AIDE_PAGES
    return cache
  })
  return pending
}

/** Pages d'aide, ou `null` tant qu'elles ne sont pas chargées. */
export function useAidePages(): AidePage[] | null {
  const [pages, setPages] = useState<AidePage[] | null>(cache)
  useEffect(() => {
    if (cache) {
      setPages(cache)
      return
    }
    let active = true
    void loadAidePages().then((loaded) => {
      if (active) setPages(loaded)
    })
    return () => {
      active = false
    }
  }, [])
  return pages
}
