export const formatDateFr = (value: string): string =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${value}T00:00:00.000Z`))

export const formatShortDate = (value: string): string =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00.000Z`))

export const currentIsoMonth = (): string => {
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`
}

export const currentIsoWeek = (): string => {
  const date = new Date()
  const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const dayNum = utcDate.getUTCDay() || 7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((utcDate.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`
}

export const shiftIsoWeek = (week: string, delta: number): string => {
  const [yearText, weekText] = week.split("-W")
  const year = Number(yearText)
  const weekNo = Number(weekText)
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Day = jan4.getUTCDay() || 7
  const mondayWeek1 = new Date(jan4)
  mondayWeek1.setUTCDate(jan4.getUTCDate() - (jan4Day - 1))
  const target = new Date(mondayWeek1)
  target.setUTCDate(mondayWeek1.getUTCDate() + (weekNo - 1 + delta) * 7)

  const dayNum = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const nextWeekNo = Math.ceil((((target.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${target.getUTCFullYear()}-W${String(nextWeekNo).padStart(2, "0")}`
}

export const monthLabelFr = (month: string): string => {
  const [year, monthIndex] = month.split("-").map(Number)
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, (monthIndex ?? 1) - 1, 1))
  )
}

export const clampPercentage = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0

/** Pourcentage à la française, une décimale au plus : 12,5 */
export const formatRateFr = (value: number): string =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(clampPercentage(value))

export const formatFcfa = (value: number): string =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

export const weekDaysFr = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]

const pointsFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 })

export type PointsAdjustmentDisplay = {
  tone: "success" | "danger" | "neutral"
  title: string
  /** Valeur lisible sans barème ni coefficient : « +2 pts », « −1 pt ». */
  text: string
}

/**
 * Affichage d'une note spontanée : des points donnés ou retirés pendant un cours.
 * Elle n'a ni barème ni coefficient : elle s'ajoute à la moyenne de la matière ou en est retirée.
 */
export const describePointsAdjustment = (points: number): PointsAdjustmentDisplay => {
  const rounded = Math.round(points * 1000) / 1000
  const amount = pointsFormatter.format(Math.abs(rounded))
  const unit = Math.abs(rounded) >= 2 ? "pts" : "pt"
  if (rounded > 0) return { tone: "success", title: "Points ajoutés", text: `+${amount} ${unit}` }
  if (rounded < 0) return { tone: "danger", title: "Points retirés", text: `−${amount} ${unit}` }
  return { tone: "neutral", title: "Aucun changement", text: "0 pt" }
}

export const sumPoints = (points: number[]): number => points.reduce((total, value) => total + value, 0)

const averageFormatter = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Moyenne sur 20 à la française (virgule), identique sur toutes les pages parent : « 10,74 ». */
export const formatAverageFr = (value: number): string => averageFormatter.format(value)

/** Montant déjà échu et non versé : ce que l'école attendait à ce jour moins ce qui est réellement encaissé. */
export const computeOverdueAmount = (cumulativeExpectedAtDate: number, confirmedPaid: number): number =>
  Math.max(0, Math.round(cumulativeExpectedAtDate - confirmedPaid))
