/** Montant minimum à verser pour confirmer une inscription en attente de caisse (option à la création d'un accord). */
export type EnrollmentMinimumDraft = { enabled: boolean; amount: string }

export const EMPTY_ENROLLMENT_MINIMUM: EnrollmentMinimumDraft = { enabled: false, amount: "" }

/** Valeur à envoyer : undefined = laisser le minimum du plan (option décochée ou élève déjà confirmé). */
export function enrollmentMinimumValue(draft: EnrollmentMinimumDraft, applicable: boolean): number | undefined {
  if (!applicable || !draft.enabled) return undefined
  const amount = Number(draft.amount)
  return Number.isFinite(amount) && amount > 0 ? amount : undefined
}

/** Option cochée : un montant strictement positif, et au plus `max` quand le reste à payer est connu. */
export function isEnrollmentMinimumValid(draft: EnrollmentMinimumDraft, applicable: boolean, max?: number): boolean {
  if (!applicable || !draft.enabled) return true
  const amount = Number(draft.amount)
  if (!Number.isFinite(amount) || amount <= 0) return false
  return max === undefined || amount <= max
}
