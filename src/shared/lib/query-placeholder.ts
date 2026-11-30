import type { QueryKey } from "@tanstack/react-query"

/**
 * Variante de `keepPreviousData` qui ne garde l'ancien résultat que dans le même périmètre.
 * Mois, semaine, page, filtre : on garde. Élève, classe, école : l'ancien résultat serait trompeur,
 * on repasse par l'état de chargement normal.
 *
 *   placeholderData: keepPreviousWithin((key) => key[2] === selectedStudentId)
 */
export const keepPreviousWithin =
  (sameScope: (previousKey: QueryKey) => boolean) =>
  <T>(previousData: T | undefined, previousQuery: { queryKey: QueryKey } | undefined): T | undefined =>
    previousQuery && sameScope(previousQuery.queryKey) ? previousData : undefined
