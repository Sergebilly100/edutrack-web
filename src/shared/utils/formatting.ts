export const formatFcfa = (value: number): string =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

/** Solde annuel : négatif seulement si l'encaissé dépasse le total dû (retour Serge du 14/11 : plus d'« Avance de »). */
export const formatFcfaBalance = (value: number): string =>
  value < 0 ? `Trop-perçu de ${formatFcfa(Math.abs(value))}` : formatFcfa(value)

export const formatMillionsFcfa = (value: number): string =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value / 1_000_000)} M FCFA`

/**
 * Montant compact pour un axe de graphique : l'unité suit l'ordre de grandeur,
 * pour qu'un encaissement de 30 000 FCFA ne s'affiche pas « 0 M FCFA ».
 */
export const formatCompactFcfa = (value: number): string => {
  const abs = Math.abs(value)
  const number = (amount: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(amount)
  if (abs >= 1_000_000) return `${number(value / 1_000_000)} M FCFA`
  if (abs >= 1_000) return `${number(value / 1_000)} k FCFA`
  return `${number(value)} FCFA`
}

export const formatRate = (rate: number): string => `${Math.round(rate)}%`

const ABIDJAN_TZ = "Africa/Abidjan"

/** Format unique des dates de mention : « 9 nov. 2026 » ou « 9 nov. 2026 à 14:30 » (heure seulement si connue). */
export const formatDateTimeFr = (value: string | Date, options: { withTime?: boolean } = {}): string => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: ABIDJAN_TZ }).format(date)
  if (options.withTime === false) return day
  const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: ABIDJAN_TZ }).format(date)
  return `${day} à ${time}`
}
