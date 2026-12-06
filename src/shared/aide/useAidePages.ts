import { useEffect, useMemo, useState } from "react"

import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { adaptAidePage } from "./aide-wording"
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

/** Pages d'aide (au terme élève / étudiant de l'école), ou `null` tant qu'elles ne sont pas chargées. */
export function useAidePages(): AidePage[] | null {
  const [pages, setPages] = useState<AidePage[] | null>(cache)
  const studentLabels = useStudentLabels()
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
  return useMemo(() => pages?.map((page) => adaptAidePage(page, studentLabels)) ?? null, [pages, studentLabels])
}
