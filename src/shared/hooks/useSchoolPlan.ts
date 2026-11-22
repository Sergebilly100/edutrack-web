import { useQuery } from "@tanstack/react-query"

import { schoolInfoQuery } from "@/shared/api/school-info.query"
import type { SchoolSmsMode } from "@/shared/lib/school-plan"

export type SchoolPlanInfo = {
  smsMode: SchoolSmsMode
  /** false en plan 1 : aucun SMS ne part pour l'école (contrôlé aussi par le serveur). */
  smsEnabled: boolean
  maxTeachers: number | null
  maxStaff: number | null
  currentTeachers: number | null
  currentStaff: number | null
}

/**
 * Plan de l'école (défini par IvoirEdu) pour adapter l'interface : options SMS masquées en
 * plan 1, quotas d'utilisateurs affichés. Tant que l'information n'est pas chargée, rien
 * n'est masqué : le serveur reste la règle (aucun SMS envoyé en plan 1, quotas refusés en 403).
 */
export function useSchoolPlan(): SchoolPlanInfo & { isLoading: boolean } {
  const query = useQuery({
    ...schoolInfoQuery,
    select: (data): SchoolPlanInfo => {
      const smsMode = data.sms_mode ?? "free"
      return {
        smsMode,
        smsEnabled: smsMode !== "disabled",
        maxTeachers: data.max_users ?? null,
        maxStaff: data.max_admin_positions ?? null,
        currentTeachers: data.current_teachers ?? null,
        currentStaff: data.current_staff ?? null,
      }
    },
  })
  return {
    ...(query.data ?? {
      smsMode: "free",
      smsEnabled: true,
      maxTeachers: null,
      maxStaff: null,
      currentTeachers: null,
      currentStaff: null,
    }),
    isLoading: query.isLoading,
  }
}
