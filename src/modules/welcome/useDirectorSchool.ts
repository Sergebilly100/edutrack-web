import { useQuery } from "@tanstack/react-query"

import { fetchSchoolInfo } from "@/modules/onboarding/onboarding.api"
import { useAuthStore } from "@/shared/store/auth.store"

/** École du directeur, sur la même entrée de cache que l'assistant de configuration. */
export function useDirectorSchool() {
  const user = useAuthStore((state) => state.user)
  return useQuery({
    queryKey: ["school-info", user?.schemaName, user?.tenantId],
    queryFn: fetchSchoolInfo,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  })
}
