/**
 * Notes spontanées (décision de Serge, nov. 2026) : le professeur donne soit une note sur 20,
 * soit un bonus / malus qui s'ajoute à la note d'un devoir ou s'en retire.
 * Affichage commun à l'espace prof, à la direction et au portail parent.
 */
const pointsFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 })
const scoreFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })

export type PointsAdjustmentDisplay = {
  tone: "success" | "danger" | "neutral"
  title: string
  /** Valeur lisible sans barème ni coefficient : « +2 pts », « −1 pt ». */
  text: string
}

const round = (value: number): number => Math.round(value * 1000) / 1000

/** Bonus / malus lisible : « +2 pts » en vert, « −1 pt » en rouge. */
export const describePointsAdjustment = (points: number): PointsAdjustmentDisplay => {
  const rounded = round(points)
  const amount = pointsFormatter.format(Math.abs(rounded))
  const unit = Math.abs(rounded) >= 2 ? "pts" : "pt"
  if (rounded > 0) return { tone: "success", title: "Points ajoutés", text: `+${amount} ${unit}` }
  if (rounded < 0) return { tone: "danger", title: "Points retirés", text: `−${amount} ${unit}` }
  return { tone: "neutral", title: "Aucun changement", text: "0 pt" }
}

export const sumPoints = (points: number[]): number => points.reduce((total, value) => total + value, 0)

/**
 * Note retenue d'un devoir : note saisie + bonus / malus, bornée au barème.
 * Même règle que l'API (shared/utils/grade-adjustment.ts) ; sert uniquement à l'affichage,
 * les moyennes viennent toujours du serveur.
 */
export const retainedScore = (score: number, maxScore: number, points: number[]): number =>
  Math.min(maxScore, Math.max(0, round(score + sumPoints(points))))

/** Note à la française : « 12,5 ». */
export const formatScoreFr = (value: number): string => scoreFormatter.format(value)
