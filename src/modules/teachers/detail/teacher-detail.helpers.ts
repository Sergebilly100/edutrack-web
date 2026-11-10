import { computeAbsenceHours, computeRemainingHours } from "@/shared/utils/salary-helpers"

type BreakdownRow = Parameters<typeof computeAbsenceHours>[0][number] & { startTime: string }

export type HoursBreakdown = {
  planned: number
  done: number
  absence: number
  remaining: number
  /** Heures ni faites, ni en absence, ni à venir : à valider ou créneau en cours. */
  pending: number
  /** Faux si faites + absence + restantes dépassent les heures prévues : la barre n'est pas fiable. */
  isConsistent: boolean
}

const EPSILON = 0.01
const round2 = (value: number): number => Math.round(value * 100) / 100

export const computeHoursBreakdown = (
  rows: BreakdownRow[],
  summary: { hoursPlanned: number; hoursDone: number },
  now: Date
): HoursBreakdown => {
  const planned = summary.hoursPlanned
  const done = summary.hoursDone
  const absence = round2(computeAbsenceHours(rows, now))
  const remaining = round2(computeRemainingHours(rows, now))
  const residual = round2(planned - done - absence - remaining)
  return {
    planned,
    done,
    absence,
    remaining,
    pending: residual > EPSILON ? residual : 0,
    isConsistent: residual >= -EPSILON,
  }
}

export const describeHoursBreakdown = (
  breakdown: HoursBreakdown,
  format: (hours: number) => string
): string => {
  const parts = [
    `${format(breakdown.done)} faites`,
    `${format(breakdown.absence)} d'absence`,
    `${format(breakdown.remaining)} restantes`,
  ]
  if (breakdown.pending > 0) parts.push(`${format(breakdown.pending)} à valider ou en cours`)
  return `${parts.join(", ")} sur ${format(breakdown.planned)}`
}

export type SalaryTone = "success" | "danger" | "warning" | "neutral"

export const salaryStatusTone = (label: string): SalaryTone => {
  if (label === "Payé") return "success"
  if (label === "Litige") return "danger"
  if (label === "En attente" || label === "Payé partiellement") return "warning"
  return "neutral"
}

/** Jour ISO (1 = lundi … 7 = dimanche) d'une date « AAAA-MM-JJ » exprimée dans le fuseau de l'école. */
export const isoDayOfWeek = (isoDate: string): number => {
  const jsDay = new Date(`${isoDate}T00:00:00Z`).getUTCDay()
  return jsDay === 0 ? 7 : jsDay
}

export const WEEK_DAYS: ReadonlyArray<{ iso: number; label: string }> = [
  { iso: 1, label: "Lundi" },
  { iso: 2, label: "Mardi" },
  { iso: 3, label: "Mercredi" },
  { iso: 4, label: "Jeudi" },
  { iso: 5, label: "Vendredi" },
]

export type AttendanceTableRow = {
  date: string
  startTime: string
  endTime: string
  attendanceStatus: string
}

const toHm = (value: string): string => value.slice(0, 5)

/** Créneaux déjà terminés sans présence : même règle que les « heures d'absence » (absent ou non marqué). */
export const countAbsencesToWatch = (rows: AttendanceTableRow[], now: Date): number =>
  rows.filter((row) => {
    if (row.attendanceStatus !== "absent" && row.attendanceStatus !== "not_marked") return false
    return new Date(`${row.date}T${toHm(row.endTime)}:00`).getTime() <= now.getTime()
  }).length

/** Créneaux jusqu'à aujourd'hui inclus, du plus récent au plus ancien. */
export const sortAttendanceRows = <T extends AttendanceTableRow>(rows: T[], todayIso: string): T[] =>
  rows
    .filter((row) => row.date <= todayIso)
    .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : toHm(b.startTime).localeCompare(toHm(a.startTime))))

/** « Mar. 10 nov. » */
export const formatShortDate = (isoDate: string): string => {
  const formatted = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00Z`)
  )
  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

export const formatTimeRange = (start: string, end: string): string => `${toHm(start)} – ${toHm(end)}`

export const formatClock = (timestamp: string | null): string | null => (timestamp && timestamp.length >= 16 ? timestamp.slice(11, 16) : null)

export const ATTENDANCE_STATUS_META: Record<string, { label: string; tone: "danger" | "neutral" | "success" | "warning" | "info" }> = {
  absent: { label: "Absent", tone: "danger" },
  not_marked: { label: "Non marqué", tone: "neutral" },
  present: { label: "Présent", tone: "success" },
  late: { label: "Retard", tone: "warning" },
  excused: { label: "Excusé", tone: "info" },
}

export const PAGE_SIZE = 12
