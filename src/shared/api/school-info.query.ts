import { apiClient } from "@/shared/api/client"
import type { SchoolSmsMode } from "@/shared/lib/school-plan"

/** Réponse brute de GET /school/info (champs lus par les hooks partagés). */
export type SchoolInfoPayload = {
  name?: string | null
  student_label?: string | null
  teaching_type?: "primaire" | "secondaire" | "superieur" | "mixte" | null
  can_export_data?: boolean | null
  /** Plan personnalisé de l'école : mode SMS et quotas (professeurs = max_users). */
  sms_mode?: SchoolSmsMode | null
  /** false tant que le directeur n'a pas finalisé l'assistant de configuration. */
  onboarding_completed?: boolean | null
  max_users?: number | null
  max_admin_positions?: number | null
  current_teachers?: number | null
  current_staff?: number | null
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
