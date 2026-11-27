import { matchPath } from "react-router-dom"

import type { PermissionKey } from "@/shared/store/auth.store"
import type { AidePage, AideRole, AideTask, AideViewer } from "./aide.types"

type Restricted = { roles?: AideRole[]; requires?: PermissionKey[] }

export function canView(item: Restricted, viewer: AideViewer): boolean {
  if (item.roles && (!viewer.role || !item.roles.includes(viewer.role))) return false
  if (item.requires && item.requires.length > 0 && !item.requires.some((key) => viewer.hasPermission(key))) return false
  return true
}

/**
 * Page d'aide d'une route. Une même route peut avoir plusieurs aides selon le rôle (ex. /dashboard :
 * direction et professeur) : avec `viewer`, on garde la première aide que ce profil peut voir.
 */
export function findAideByPath(pathname: string, pages: AidePage[], viewer?: AideViewer): AidePage | undefined {
  const matching = pages.filter((page) => page.chemins.some((chemin) => matchPath({ path: chemin, end: true }, pathname) !== null))
  return viewer ? matching.find((page) => canView(page, viewer)) : matching[0]
}

export function visibleAidePages(viewer: AideViewer, pages: AidePage[]): AidePage[] {
  return pages.filter((page) => canView(page, viewer))
}

export function isTaskAvailable(task: AideTask, viewer: AideViewer): boolean {
  return canView(task, viewer)
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

/** Recherche insensible aux accents et à la casse dans le titre, le résumé, les tâches et leurs étapes. */
export function matchesQuery(page: AidePage, query: string): boolean {
  const needle = normalize(query.trim())
  if (!needle) return true
  const haystack = normalize([page.titre, page.resume, ...(page.prerequis ?? []), ...page.taches.flatMap((task) => [task.titre, ...task.etapes])].join(" "))
  return haystack.includes(needle)
}

export function taskMatchesQuery(task: AideTask, query: string): boolean {
  const needle = normalize(query.trim())
  if (!needle) return true
  return normalize([task.titre, ...task.etapes].join(" ")).includes(needle)
}
