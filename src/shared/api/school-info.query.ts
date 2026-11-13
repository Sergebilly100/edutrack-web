import { apiClient } from "@/shared/api/client"

/** Réponse brute de GET /school/info (champs lus par les hooks partagés). */
export type SchoolInfoPayload = {
  name?: string | null
  student_label?: string | null
  teaching_type?: "primaire" | "secondaire" | "superieur" | "mixte" | null
  can_export_data?: boolean | null
}

/**
 * Requête partagée de GET /school/info pour les hooks transverses (libellé élève, droit
 * d'export). Audit F-T11-04 : deux clés distinctes déclenchaient deux appels identiques sur
 * chaque écran ; chaque hook lit maintenant son champ via `select` sur la même entrée de cache.
 */
export const schoolInfoQuery = {
  queryKey: ["school", "info"] as const,
  queryFn: async (): Promise<SchoolInfoPayload> => (await apiClient.get<SchoolInfoPayload>("/school/info")).data,
  staleTime: 1000 * 60 * 10,
}
