import type { EvaluationWithGrades } from "./academic.api"

/** Un cours du jour, réduit à ce qui permet de retrouver son devoir. */
export type CourseRef = {
  classId: string
  subjectId: string | null | undefined
  /** AAAA-MM-JJ */
  date: string
  /** HH:MM (les secondes éventuelles sont ignorées). */
  startTime: string
}

const isoWeekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7

/**
 * Devoirs prévus sur ce cours : même date et même matière. Quand le devoir vise un créneau précis
 * et que ce créneau fait bien partie de la journée, lui seul porte le rappel (même règle que chez le parent).
 */
export function evaluationsOnCourse(
  course: CourseRef,
  dayCourses: CourseRef[],
  evaluations: EvaluationWithGrades[],
): EvaluationWithGrades[] {
  return evaluations.filter((evaluation) => {
    if (evaluation.type !== "scheduled" || evaluation.evaluationDate !== course.date) return false
    if (!course.subjectId || evaluation.subjectId !== course.subjectId) return false
    const linkedStart = evaluation.dayOfWeek === isoWeekday(course.date) ? evaluation.startTime?.slice(0, 5) : ""
    if (!linkedStart) return true
    const linkedCourseExists = dayCourses.some((other) =>
      other.classId === course.classId && other.subjectId === course.subjectId && other.startTime.slice(0, 5) === linkedStart)
    return !linkedCourseExists || course.startTime.slice(0, 5) === linkedStart
  })
}

/** « Évaluation prévue » ou « 2 évaluations prévues » ; chaîne vide s'il n'y en a pas. */
export const plannedEvaluationLabel = (count: number): string =>
  count === 0 ? "" : count === 1 ? "Évaluation prévue" : `${count} évaluations prévues`
