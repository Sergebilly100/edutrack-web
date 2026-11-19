import { formatRate } from "@/shared/utils/formatting"
import type { DashboardStatsStudentAttendance } from "./dashboard.api"

const plural = (count: number, singular: string, pluralForm: string) => (count > 1 ? pluralForm : singular)

/**
 * Textes de l'indicateur « présence élèves » du jour.
 *
 * Le taux ne porte que sur les élèves effectivement appelés : sans appel, on
 * affiche « — » et non « 0 % » (un 0 % ferait croire que les élèves sont
 * absents alors que c'est l'appel qui manque, souvent parce que le
 * professeur est absent). Les cours non assurés sont nommés à part.
 */
export function describeStudentAttendance(stats: DashboardStatsStudentAttendance): { value: string; detail: string } {
  const { courses } = stats
  if (courses.total === 0) {
    return { value: "—", detail: "Aucun cours programmé aujourd’hui" }
  }

  const heldOrExpected = Math.max(0, courses.total - courses.notHeld)
  const parts: string[] = []
  if (heldOrExpected > 0) {
    parts.push(`Appel fait pour ${courses.rollcallDone}/${heldOrExpected} cours`)
  }
  const totalAbsences = stats.absent + stats.excused
  if (totalAbsences > 0) {
    parts.push(
      stats.excused > 0
        ? `${totalAbsences} ${plural(totalAbsences, "absence", "absences")} dont ${stats.excused} ${plural(stats.excused, "justifiée", "justifiées")}`
        : `${totalAbsences} ${plural(totalAbsences, "absence", "absences")}`
    )
  }
  // if (courses.notHeld > 0) {
  //   parts.push(`${courses.notHeld} ${plural(courses.notHeld, "cours non assuré", "cours non assurés")} (professeur absent)`)
  // }

  if (heldOrExpected === 0) parts.unshift("Aucun cours assuré aujourd’hui")

  return { value: stats.rate === null ? "—" : formatRate(stats.rate), detail: parts.join(" · ") }
}
