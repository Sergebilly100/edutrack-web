import type { PaymentMethod, TuitionScheduleStep } from "@/modules/finance/finance.api"

const DAY_MS = 86_400_000

/** Date « AAAA-MM-JJ » (ou ISO) → Date UTC minuit, sans décalage de fuseau. */
const toUtcDate = (value: string): Date => new Date(`${value.slice(0, 10)}T00:00:00Z`)

const dateFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" })

export const formatDay = (value: string): string =>
  dateFormat({ day: "numeric", month: "short" }).format(toUtcDate(value))

export const formatFullDate = (value: string): string =>
  dateFormat({ day: "numeric", month: "long", year: "numeric" }).format(toUtcDate(value))

export const formatShortDate = (value: string): string =>
  dateFormat({ day: "numeric", month: "short", year: "numeric" }).format(toUtcDate(value))

export const formatWeekdayDate = (value: string): string =>
  dateFormat({ weekday: "long", day: "numeric", month: "short" }).format(toUtcDate(value))

export const formatMonthTitle = (monthKey: string): string => {
  const label = dateFormat({ month: "long", year: "numeric" }).format(toUtcDate(`${monthKey}-01`))
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Date et heure à l'heure d'Abidjan, pour les messages. */
export const formatDateTime = (value: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "Africa/Abidjan" }).format(date)
  return `${part({ day: "numeric", month: "short" })} ${part({ hour: "2-digit", minute: "2-digit" })}`
}

export const formatTime = (value: string | null | undefined): string => (value ? value.slice(0, 5) : "")

/** « 08:00 – 09:00 », ou chaîne vide si le créneau est inconnu. */
export const formatSlotRange = (start: string | null | undefined, end: string | null | undefined): string =>
  start && end && start !== "-" && end !== "-" ? `${formatTime(start)} – ${formatTime(end)}` : ""

/** Âge en années entières à une date donnée ; null si la date de naissance est absente ou invalide. */
export const computeAge = (birthDate: string | null | undefined, now: Date = new Date()): number | null => {
  if (!birthDate) return null
  const birth = toUtcDate(birthDate)
  if (Number.isNaN(birth.getTime())) return null
  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  const hadBirthday = now.getUTCMonth() > birth.getUTCMonth()
    || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() >= birth.getUTCDate())
  if (!hadBirthday) age -= 1
  return age >= 0 ? age : null
}

/** Moyennes : virgule, toujours 2 décimales. */
export const formatAverage = (value: number): string =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)

/** Notes saisies : décimales réelles (17,5 reste 17,5), 2 au plus. */
export const formatScore = (value: number): string =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value)

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  mobile_money: "Mobile Money",
  cash: "Espèces",
  bank_transfer: "Virement bancaire",
}

export const paymentMethodLabel = (method: string): string =>
  PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method.replace(/_/g, " ")

/** Note sur 20 sous la moyenne : rouge. Les barèmes différents sont ramenés sur 20. */
export const isFailingScore = (score: number, maxScore: number): boolean =>
  maxScore > 0 && (score / maxScore) * 20 < 10

export const scoreAriaLabel = (input: { score: number; maxScore: number; label: string; date: string | null }): string => {
  const date = input.date ? `, ${formatDay(input.date)}` : ""
  return `${formatScore(input.score)} sur ${formatScore(input.maxScore)}, ${input.label}${date}`
}

/** Clé « AAAA-MM » pour regrouper par mois. */
export const monthKey = (value: string): string => value.slice(0, 7)

export function groupByMonth<T>(items: readonly T[], getDate: (item: T) => string): Array<{ month: string; items: T[] }> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = monthKey(getDate(item))
    const bucket = groups.get(key)
    if (bucket) bucket.push(item)
    else groups.set(key, [item])
  }
  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([month, list]) => ({ month, items: list }))
}

export type InstallmentStatus = "paid" | "late" | "upcoming"

export type Installment = {
  index: number
  dueDate: string
  /** Montant de ce versement, après plafonnement à la scolarité due (remise comprise). */
  amount: number
  /** Part déjà couverte par les paiements confirmés (affectés dans l'ordre des échéances). */
  paid: number
  status: InstallmentStatus
  /** Jours écoulés depuis la date limite, pour une échéance en retard. */
  daysLate: number
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100

/**
 * Statut des échéances, même règle que la situation financière de l'API :
 * une échéance est couverte quand le total payé atteint le cumul attendu à sa date
 * (plafonné à la scolarité due) ; elle est en retard si sa date limite est atteinte sans être couverte.
 * Les paiements sont affectés dans l'ordre : une échéance peut être partiellement couverte.
 */
export function computeInstallments(input: {
  steps: readonly TuitionScheduleStep[]
  confirmedPaid: number
  tuitionDue: number
  today: string
}): Installment[] {
  const steps = [...input.steps].sort((left, right) => left.dueDate.localeCompare(right.dueDate))
  const paidTotal = roundMoney(input.confirmedPaid)
  let previousCumulative = 0
  return steps.map((step, index) => {
    const cumulative = Math.min(step.cumulativeAmountExpected, input.tuitionDue)
    const amount = roundMoney(Math.max(0, cumulative - previousCumulative))
    const paid = roundMoney(Math.min(amount, Math.max(0, paidTotal - previousCumulative)))
    previousCumulative = cumulative
    const covered = paidTotal >= cumulative
    const due = step.dueDate.slice(0, 10) <= input.today
    const status: InstallmentStatus = covered ? "paid" : due ? "late" : "upcoming"
    return {
      index: index + 1, dueDate: step.dueDate, amount, paid, status,
      daysLate: status === "late" ? Math.max(0, daysBetween(step.dueDate.slice(0, 10), input.today)) : 0,
    }
  })
}

export const todayIso = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Abidjan" }).format(now)

export const percent = (part: number, total: number): number =>
  total > 0 ? Math.max(0, Math.min(100, Math.round((part / total) * 100))) : 0

export const daysBetween = (from: string, to: string): number =>
  Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / DAY_MS)

/** Extension de fichier en majuscules (« PDF », « JPG ») ; chaîne vide si inconnue. */
export const fileExtension = (name: string): string => {
  const dot = name.lastIndexOf(".")
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : ""
}
