import { useQueries } from "@tanstack/react-query"

import { fetchEvaluationsScope, type TeacherAcademicContext } from "./academic.api"
import { evaluationsOnCourse, plannedEvaluationLabel, type CourseRef } from "./planned-evaluations"

/**
 * Rappel « évaluation prévue » des cours d'une journée.
 * Même requête `evaluations-scope` que les écrans Notes : déjà en cache, donc lisible hors ligne après un passage.
 */
export function usePlannedEvaluations(
  context: TeacherAcademicContext | undefined,
  courses: CourseRef[],
): (course: CourseRef) => string {
  const targets = [...new Map(courses.flatMap((course) => {
    const schoolClass = context?.classes?.find((item) => item.id === course.classId)
    const period = context?.gradingPeriods?.find((item) =>
      item.schoolYearId === schoolClass?.schoolYearId && item.startDate <= course.date && course.date <= item.endDate)
    return period ? [[`${course.classId}:${period.id}`, { classId: course.classId, periodId: period.id }] as const] : []
  })).values()]
  const queries = useQueries({
    queries: targets.map(({ classId, periodId }) => ({
      queryKey: ["evaluations-scope", classId, periodId],
      queryFn: () => fetchEvaluationsScope(classId, periodId),
    })),
  })

  return (course) => {
    const evaluations = targets.flatMap((target, index) =>
      target.classId === course.classId ? queries[index]?.data?.evaluations ?? [] : [])
    return plannedEvaluationLabel(evaluationsOnCourse(course, courses, evaluations).length)
  }
}
