import type { PaymentMethod } from "./finance.api"

type FinancialAmount = number | string

export const PAYMENT_METHOD_COLORS: Record<PaymentMethod, string> = {
  cash: "hsl(var(--primary))",
  mobile_money: "var(--stat-success-fg)",
  bank_transfer: "var(--stat-warning-fg)",
}

const amount = (value: FinancialAmount): number => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    throw new Error("Montant financier invalide.")
  }
  return parsed
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100

export const parseFinancialAmount = (value: unknown): number | null => {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "string" && value.trim() === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const calculateToDateBalance = (
  expectedToDate: FinancialAmount,
  collected: FinancialAmount,
): number => roundMoney(amount(expectedToDate) - amount(collected))

export const calculateAnnualRemainingBalance = (
  annualTotalDue: FinancialAmount,
  collected: FinancialAmount,
): number => roundMoney(amount(annualTotalDue) - amount(collected))

export const RECOVERY_RATE_THRESHOLDS = {
  warning: 85,
  success: 95,
} as const

export type RecoveryTone = "success" | "warning" | "danger"

export const recoveryRatePercent = (
  expected: FinancialAmount,
  collected: FinancialAmount,
): number => {
  const expectedAmount = amount(expected)
  if (expectedAmount <= 0) return 100
  return Math.round((amount(collected) / expectedAmount) * 100)
}

export const recoveryProgressValue = (rate: number): number =>
  Math.max(0, Math.min(100, rate))

export const recoveryTone = (rate: number): RecoveryTone => {
  if (rate >= RECOVERY_RATE_THRESHOLDS.success) return "success"
  if (rate >= RECOVERY_RATE_THRESHOLDS.warning) return "warning"
  return "danger"
}

/**
 * Impayé à date d'un périmètre (école, niveau, classe). Retour Serge (14/11) : le calcul
 * « attendu − encaissé » laissait les élèves en avance masquer les impayés des autres et
 * affichait « Avance de … » sous « Impayé à date ». L'API fournit `remaining_to_collect`
 * (somme par élève, jamais négative) ; à défaut, le solde net est borné à zéro.
 */
export const overdueToDateAmount = (
  expectedToDate: FinancialAmount,
  collected: FinancialAmount,
  remainingToCollect?: FinancialAmount | null,
): number => roundMoney(Math.max(0, remainingToCollect !== undefined && remainingToCollect !== null
  ? amount(remainingToCollect)
  : calculateToDateBalance(expectedToDate, collected)))

/** Taux à date sur la même base que l'impayé : part de l'attendu effectivement réglée. */
export const toDateRecoveryRate = (expectedToDate: FinancialAmount, overdueToDate: number): number => {
  const expected = amount(expectedToDate)
  if (expected <= 0) return 100
  return Math.round(((expected - overdueToDate) / expected) * 100)
}

export const calculateFinancialBalances = (input: {
  expectedToDate: FinancialAmount
  collected: FinancialAmount
  annualTotalDue: FinancialAmount
  remainingToCollect?: FinancialAmount | null
}): {
  overdueToDate: number
  /** Versements anticipés : encaissé au-delà des échéances échues (élèves en avance). */
  advancePaid: number
  /** Encaissé imputé aux échéances échues : attendu − encaissé sur échéances = impayé. */
  collectedOnDue: number
  annualRemaining: number
  upcomingDue: number
} => {
  const collected = amount(input.collected)
  const overdueToDate = overdueToDateAmount(input.expectedToDate, collected, input.remainingToCollect)
  const advancePaid = roundMoney(Math.max(0, overdueToDate - calculateToDateBalance(input.expectedToDate, collected)))
  const annualRemaining = calculateAnnualRemainingBalance(input.annualTotalDue, collected)

  return {
    overdueToDate,
    advancePaid,
    collectedOnDue: roundMoney(collected - advancePaid),
    annualRemaining,
    upcomingDue: roundMoney(annualRemaining - overdueToDate),
  }
}
