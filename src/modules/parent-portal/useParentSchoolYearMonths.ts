import { useQuery } from "@tanstack/react-query"
import { fetchParentSchoolConfig } from "@/modules/parent-portal/parent.api"
import { addMonths, getCurrentMonth } from "@/shared/utils/month"

type ParentSchoolYearMonthsResult = {
  months: string[]
  isLoading: boolean
}

/**
 * Mois de l'année scolaire active, du plus récent au plus ancien, sans mois futurs.
 * Sans année connue : 6 derniers mois.
 */
export function schoolYearMonths(startDate: string | null, endDate: string | null, today = getCurrentMonth()): string[] {
  if (!startDate || !endDate) return Array.from({ length: 6 }, (_, i) => addMonths(today, -i))
  const minMonth = startDate.slice(0, 7)
  const maxMonth = endDate.slice(0, 7)
  const months: string[] = []
  for (let cursor = maxMonth < today ? maxMonth : today; cursor >= minMonth; cursor = addMonths(cursor, -1)) {
    months.push(cursor)
  }
  return months
}

/** Charge les bornes de l'année depuis /parent/school-config (JWT parent). */
export function useParentSchoolYearMonths(): ParentSchoolYearMonthsResult {
  const configQuery = useQuery({
    queryKey: ["parent", "school-config"],
    queryFn: fetchParentSchoolConfig,
    staleTime: 5 * 60 * 1000,
  })
  const months = configQuery.data
    ? schoolYearMonths(configQuery.data.activeSchoolYearStartDate, configQuery.data.activeSchoolYearEndDate)
    : []
  return { months, isLoading: configQuery.isLoading }
}
