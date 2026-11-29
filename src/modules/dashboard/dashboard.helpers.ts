import type { SalaryStatus } from "@/shared/components/SalaryRow"

import type {
  DashboardCourseItem,
  DashboardSalarySummaryItem,
} from "./dashboard.api"

export const QUERY_STALE_TIME = 60_000
export const TODAY_REFETCH_INTERVAL = 120_000

export const formatToday = (value: Date) =>
  value.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  })

export const formatHours = (value: string): string => {
  if (!value) {
    return "--:--"
  }

  if (/^\d{2}:\d{2}/.test(value)) {
    return value.slice(0, 5)
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return value
  }

  return parsed.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  })
}

export const buildCourseDateTime = (date: string, time: string): Date | null => {
  if (!date || !time) {
    return null
  }

  const normalizedTime = /^\d{2}:\d{2}/.test(time) ? time.slice(0, 8) : time
  const parsed = new Date(`${date}T${normalizedTime}`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export const isPresentLikeCourse = (course: DashboardCourseItem): boolean =>
  course.status === "present" || course.status === "late"

export const hasCourseStartedFor15Minutes = (
  date: string,
  startTime: string,
  now: Date
): boolean => {
  const startsAt = buildCourseDateTime(date, startTime)
  if (!startsAt) {
    return false
  }

  return now.getTime() - startsAt.getTime() >= 15 * 60 * 1000
}

export const courseStatusMeta: Record<string, { label: string; className: string }> = {
  present: {
    label: "Présent",
    className:
      "border-green-200 bg-green-50 text-green-700 dark:border-green-900/50 dark:bg-green-950/40 dark:text-green-200",
  },
  late: {
    label: "Retard",
    className:
      "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  },
  absent: {
    label: "Absent",
    className:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
  },
  default: {
    label: "En attente",
    className:
      "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  },
}

export type DashboardSalaryRow = DashboardSalarySummaryItem & {
  salaryRowStatus: SalaryStatus
  salaryStatusLabel?: string
  salaryStatusClassName?: string
}

export const toDashboardSalaryRow = (
  item: DashboardSalarySummaryItem
): DashboardSalaryRow => {
  if (item.status === "Salaire fixe") {
    return {
      ...item,
      salaryRowStatus: "paid",
      salaryStatusLabel: "Salaire fixe",
      salaryStatusClassName: "border-slate-200 bg-slate-50 text-slate-700",
    }
  }

  if (item.status !== "disputed" && item.isPartiallyPaid) {
    return {
      ...item,
      salaryRowStatus: item.status === "pending" ? "pending" : "paid",
      salaryStatusLabel: "Payé partiellement",
      salaryStatusClassName: "border-amber-200 bg-amber-50 text-amber-900",
    }
  }

  if (item.status === "nothing_to_pay") {
    return {
      ...item,
      salaryRowStatus: "nothing_to_pay",
      salaryStatusLabel: "Rien à payer",
      salaryStatusClassName: "border-slate-200 bg-slate-50 text-slate-700",
    }
  }

  return {
    ...item,
    salaryRowStatus: item.status,
  }
}

/** Demi-largeur de l'extrait « Présences professeurs aujourd'hui » : 2 h avant et 2 h après l'heure actuelle. */
export const TODAY_COURSES_WINDOW_MS = 2 * 60 * 60 * 1000

/**
 * Présences professeurs du jour : par défaut, un extrait centré sur l'heure actuelle (ex. à 12h, les cours
 * de 10h à 14h). Un cours y figure s'il chevauche la fenêtre [maintenant − 2 h ; maintenant + 2 h] : il se
 * termine après le début de la fenêtre et commence au plus tard à sa fin. La fenêtre glisse avec l'heure, les
 * cours trop anciens sortent et les suivants entrent. `showAll` donne toute la journée, du plus ancien au plus
 * récent. Un cours dont l'heure est illisible reste visible plutôt que d'être caché par erreur.
 */
export const selectTodayCourses = (
  courses: DashboardCourseItem[],
  date: string,
  now: Date,
  showAll: boolean
): { visible: DashboardCourseItem[]; total: number; hiddenCount: number } => {
  const timeOf = (time: string) => buildCourseDateTime(date, time)?.getTime() ?? null
  const sorted = [...courses].sort((a, b) =>
    (timeOf(a.startTime) ?? 0) - (timeOf(b.startTime) ?? 0) || a.endTime.localeCompare(b.endTime))
  const windowStart = now.getTime() - TODAY_COURSES_WINDOW_MS
  const windowEnd = now.getTime() + TODAY_COURSES_WINDOW_MS
  const visible = showAll
    ? sorted
    : sorted.filter((course) => {
        const startsAt = timeOf(course.startTime)
        if (startsAt === null) return true
        const endsAt = timeOf(course.endTime) ?? startsAt
        return endsAt > windowStart && startsAt <= windowEnd
      })
  return { visible, total: sorted.length, hiddenCount: sorted.length - visible.length }
}

/** Niveaux affichés d'emblée sur « Progression pédagogique » : au-delà, le reste passe derrière « Afficher tout ». */
export const PROGRESSION_LEVELS_PREVIEW = 4

/** Extrait des niveaux (ordre de l'API conservé) ; `showAll` donne la liste complète. */
export const selectProgressionLevels = <T,>(levels: readonly T[], showAll: boolean, limit = PROGRESSION_LEVELS_PREVIEW): { visible: T[]; hiddenCount: number } => {
  const visible = showAll ? [...levels] : levels.slice(0, limit)
  return { visible, hiddenCount: levels.length - visible.length }
}
