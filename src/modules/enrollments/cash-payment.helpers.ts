import type { EnrollmentPaymentSummary } from "./enrollments.api"
import { formatFcfa } from "@/shared/utils/formatting"

/** Montants saisis en francs CFA : entiers, conservés en chiffres, affichés par groupes de trois. */
const MAX_DIGITS = 12

export const toAmountDigits = (value: string): string => value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, MAX_DIGITS)

/** Un montant collé avec des centimes (« 50 000,50 FCFA ») perd sa partie décimale au lieu de la concaténer. */
export const toPastedAmountDigits = (value: string): string =>
  toAmountDigits(value.replace(/[.,]\d{1,2}(?=\s*(?:F\s*CFA)?\s*$)/i, ""))

export const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ")

export const formatAmount = (value: number): string => groupThousands(String(Math.round(value)))

/** Position du curseur, dans le texte groupé, juste après le n-ième chiffre. */
export const caretAfterDigits = (formatted: string, digitCount: number): number => {
  if (digitCount <= 0) return 0
  let seen = 0
  for (let index = 0; index < formatted.length; index += 1) {
    if (/\d/.test(formatted[index]!)) seen += 1
    if (seen === digitCount) return index + 1
  }
  return formatted.length
}

/**
 * Reste de scolarité après un paiement d'inscription valide. Même répartition que le serveur
 * (`allocateEnrollmentPayment`, API shared/utils/parent-alerts) : l'abonnement imposé aux alertes parents est
 * prélevé d'abord, le solde va à la scolarité, sans dépasser le reste dû.
 */
export const remainingTuitionAfterPayment = (amount: number, remainingTuition: number, parentAlertsAmount: number): number => {
  const tuitionPart = Math.min(amount - parentAlertsAmount, remainingTuition)
  return Math.max(0, Math.round((remainingTuition - tuitionPart) * 100) / 100)
}

/** Pastilles à afficher près du montant de scolarité quand un accord s'applique à l'élève. */
export const tuitionAgreementBadges = (agreement: EnrollmentPaymentSummary["tuitionAgreement"]): string[] => {
  if (!agreement) return []
  const badges: string[] = []
  if (agreement.overrideTotalAmount !== null) badges.push("Montant personnalisé accordé")
  else if (agreement.discountAmount) badges.push(`Remise : −${formatFcfa(agreement.discountAmount)}`)
  const count = agreement.scheduleInstallmentCount
  if (count) badges.push(`Échéancier négocié : ${count} versement${count > 1 ? "s" : ""}`)
  return badges
}

/** Tarif du niveau à rappeler : seulement quand l'accord change le montant de la scolarité. */
export const tariffBeforeAgreement = (agreement: EnrollmentPaymentSummary["tuitionAgreement"], totalDue: number): number | null =>
  agreement && agreement.planTuitionAmount !== totalDue ? agreement.planTuitionAmount : null
