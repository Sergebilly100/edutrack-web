import { useQueries } from "@tanstack/react-query"

import { businessToday } from "@/shared/lib/academic-calendar"
import { fetchEvaluationsScope, type TeacherAcademicContext } from "./academic.api"
import { isClassClosedInPeriod } from "./period-state"
import { countDueMissingGrades, defaultEntryPeriodId, oldestPendingEvaluation, summarizeClassProgress, type ClassProgress, type OldestPending } from "./teacher-class-progress.logic"

export type TeacherClassProgressRow = {
  classId: string
  className: string
  levelName: string
  periodId: string
  periodLabel: string
  /** Dernier jour de la période de saisie (AAAA-MM-JJ). */
  periodEndDate: string
  /** Devoir passé qui attend ses notes depuis le plus longtemps. */
  oldestPending: OldestPending | null
  /** Notes manquantes sur les devoirs dont la date est passée (hors devoirs à venir). */
  dueMissing: number
  progress: ClassProgress | null
  isLoading: boolean
  isError: boolean
}

/**
 * Avancement de chaque classe du professeur sur sa période de saisie.
 * Réutilise la requête `evaluations-scope` des écrans Notes : une seule source, déjà en cache.
 */
export function useTeacherClassProgress(
  context: TeacherAcademicContext | undefined,
  options: { periodId?: string; enabled?: boolean } = {},
): { rows: TeacherClassProgressRow[]; isLoading: boolean } {
  const { periodId: periodIdOverride, enabled = true } = options
  const classes = context?.classes ?? []
  const today = businessToday()
  const targets = classes.map((teachingClass) => {
    const periods = (context?.gradingPeriods ?? []).filter((period) => period.schoolYearId === teachingClass.schoolYearId)
    const periodId = periodIdOverride && periods.some((period) => period.id === periodIdOverride)
      ? periodIdOverride
      : defaultEntryPeriodId(periods, today)
    const period = periods.find((item) => item.id === periodId)
    return { teachingClass, period }
  })
  const queries = useQueries({
    queries: targets.map(({ teachingClass, period }) => ({
      queryKey: ["evaluations-scope", teachingClass.id, period?.id ?? ""],
      queryFn: () => fetchEvaluationsScope(teachingClass.id, period?.id ?? ""),
      enabled: enabled && Boolean(period),
    })),
  })
  const rows = targets.map(({ teachingClass, period }, index): TeacherClassProgressRow => {
    const query = queries[index]
    const scope = query?.data
    const closed = Boolean(scope?.periodState?.isClosed) || isClassClosedInPeriod(period, teachingClass.id)
    return {
      classId: teachingClass.id,
      className: teachingClass.name,
      levelName: teachingClass.levelName,
      periodId: period?.id ?? "",
      periodLabel: period?.label ?? "",
      periodEndDate: period?.endDate ?? "",
      oldestPending: scope && !closed ? oldestPendingEvaluation(scope.evaluations ?? [], scope.preparation ?? [], today) : null,
      dueMissing: scope && !closed ? countDueMissingGrades(scope.evaluations ?? [], scope.preparation ?? [], today) : 0,
      progress: scope ? summarizeClassProgress(scope.preparation ?? [], closed) : null,
      isLoading: enabled && Boolean(period) && Boolean(query?.isLoading),
      isError: Boolean(query?.isError),
    }
  })
  return { rows, isLoading: rows.some((row) => row.isLoading) }
}
