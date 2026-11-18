import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router-dom"

import { businessToday } from "@/shared/lib/academic-calendar"
import { fetchTeacherAcademicContext } from "./academic.api"
import { defaultEntryPeriodId } from "./teacher-class-progress.logic"

/**
 * Classe et période de l'espace Notes. Elles vivent dans l'URL : elles suivent le professeur d'un
 * onglet à l'autre. Un professeur d'une seule classe n'a rien à choisir ; la période par défaut est
 * la période de saisie ouverte la plus récente.
 */
export function useNotesSelection() {
  const [searchParams, setSearchParams] = useSearchParams()
  const contextQuery = useQuery({ queryKey: ["academic", "teacher-context"], queryFn: fetchTeacherAcademicContext })
  const classes = contextQuery.data?.classes ?? []
  const classId = searchParams.get("classId") || (classes.length === 1 ? classes[0]!.id : "")
  const selectedClass = classes.find((item) => item.id === classId)
  const yearClass = selectedClass ?? classes[0]
  const periods = (contextQuery.data?.gradingPeriods ?? []).filter((period) => !yearClass || period.schoolYearId === yearClass.schoolYearId)
  const periodId = searchParams.get("gradingPeriodId") || defaultEntryPeriodId(periods, businessToday())
  const activePeriod = periods.find((period) => period.id === periodId)

  const setParam = (key: "classId" | "gradingPeriodId", value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  return {
    contextQuery,
    classes,
    classId,
    selectedClass,
    periods,
    periodId,
    activePeriod,
    setClassId: (value: string) => setParam("classId", value),
    setPeriodId: (value: string) => setParam("gradingPeriodId", value),
  }
}
