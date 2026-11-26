import type { StatusTone } from "@/shared/components/StatusPill"
import { computeAbsenceHours, computeRemainingHours, toSortableTime } from "@/shared/utils/salary-helpers"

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

export type WeekSlotStateKey = "present" | "absent" | "pending" | "ongoing" | "upcoming"

export type WeekSlotState = {
  key: WeekSlotStateKey
  label: string
  tone: StatusTone
  /** Précision affichée sous la pastille (ex. « Retard 10 min »). */
  detail: string | null
}

export type WeekSlotAttendance = {
  date: string
  startTime: string
  endTime: string
  attendanceStatus: string
  validationStatus: string | null
  lateMinutes: number | null
}

const slotMoment = (date: string, time: string): number => new Date(`${date}T${toSortableTime(time)}:00`).getTime()

/**
 * État d'un créneau de la semaine : mêmes règles que les heures du mois (présent / absent / à valider / à venir).
 * Un pointage en attente de validation prime sur « Présent » ; sans pointage, le créneau est « à venir » avant
 * son début, « en cours » jusqu'à sa fin, puis « absent ».
 */
export const resolveWeekSlotState = (row: WeekSlotAttendance, now: Date): WeekSlotState => {
  const present = row.attendanceStatus === "present" || row.attendanceStatus === "late"
  if (present && row.validationStatus === "pending") return { key: "pending", label: "À valider", tone: "warning", detail: null }
  if (present) {
    const late = row.attendanceStatus === "late" && row.lateMinutes ? `Retard ${row.lateMinutes} min` : null
    return { key: "present", label: "Présent", tone: "success", detail: late }
  }
  if (row.attendanceStatus === "absent") return { key: "absent", label: "Absent", tone: "danger", detail: null }
  if (slotMoment(row.date, row.startTime) > now.getTime()) return { key: "upcoming", label: "À venir", tone: "neutral", detail: null }
  if (slotMoment(row.date, row.endTime) > now.getTime()) return { key: "ongoing", label: "En cours", tone: "info", detail: null }
  return { key: "absent", label: "Absent", tone: "danger", detail: null }
}

/** Fond et bordure de la carte de créneau selon son état (tokens DESIGN.md §2). */
export const WEEK_SLOT_CARD_CLASS: Record<WeekSlotStateKey, string> = {
  present: "border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950",
  absent: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950",
  pending: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950",
  ongoing: "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950",
  upcoming: "border-border bg-muted/40",
}

/** Dates « AAAA-MM-JJ » du lundi au vendredi de la semaine qui contient `todayIso`, indexées par jour ISO (1 à 5). */
export const weekDayDates = (todayIso: string): Record<number, string> => {
  const base = new Date(`${todayIso}T00:00:00Z`).getTime()
  const monday = base - (isoDayOfWeek(todayIso) - 1) * 86_400_000
  return Object.fromEntries(
    WEEK_DAYS.map((day) => [day.iso, new Date(monday + (day.iso - 1) * 86_400_000).toISOString().slice(0, 10)])
  )
}
