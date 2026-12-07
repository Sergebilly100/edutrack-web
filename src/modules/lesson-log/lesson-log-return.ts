/**
 * D'où le professeur a ouvert la rédaction d'une séance : « Retour » (et l'envoi) l'y ramènent, sur le même cours.
 * Sans origine connue (liste du cahier de textes, lien direct), il revient au cahier de textes.
 */
export type LessonLogReturn = { to: string; label: string }

const LESSON_LOG_HOME: LessonLogReturn = { to: "/cahier-de-textes", label: "Cahier de textes" }

export const fromDashboard: LessonLogReturn = { to: "/dashboard", label: "Aujourd’hui" }

export const fromCourse = (date: string, scheduleId: string): LessonLogReturn => ({
  to: `/attendance?date=${encodeURIComponent(date)}&cours=${encodeURIComponent(scheduleId)}`,
  label: "Mon planning",
})

export function lessonLogReturnFrom(state: unknown): LessonLogReturn {
  const from = (state as { from?: Partial<LessonLogReturn> } | null)?.from
  return from?.to?.startsWith("/") && from.label ? { to: from.to, label: from.label } : LESSON_LOG_HOME
}
