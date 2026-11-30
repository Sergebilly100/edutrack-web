/**
 * Plan personnalisé d'une école (nov. 2026) : types et libellés partagés par la console
 * super admin (création en 2 étapes, fiche école, listes, revenus) et l'app école.
 * Règles côté serveur : edutrack-api/src/shared/utils/school-plan.ts (miroir côté web).
 */

export const SCHOOL_BILLING_CYCLES = ["monthly", "quarterly", "semiannual", "annual"] as const
export type SchoolBillingCycle = (typeof SCHOOL_BILLING_CYCLES)[number]

export const SCHOOL_SMS_MODES = ["disabled", "subscription", "free"] as const
export type SchoolSmsMode = (typeof SCHOOL_SMS_MODES)[number]

export const BILLING_CYCLE_MONTHS: Readonly<Record<SchoolBillingCycle, number>> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
}

export const BILLING_CYCLE_LABELS: Readonly<Record<SchoolBillingCycle, string>> = {
  monthly: "Mensuel",
  quarterly: "Trimestriel",
  semiannual: "Semestriel",
  annual: "Annuel",
}

/** « par mois », « par trimestre »… pour suffixer un montant. */
export const BILLING_CYCLE_PER: Readonly<Record<SchoolBillingCycle, string>> = {
  monthly: "par mois",
  quarterly: "par trimestre",
  semiannual: "par semestre",
  annual: "par an",
}

export const SMS_MODE_PLAN_NUMBER: Readonly<Record<SchoolSmsMode, 1 | 2 | 3>> = {
  disabled: 1,
  subscription: 2,
  free: 3,
}

export const SMS_MODE_LABELS: Readonly<Record<SchoolSmsMode, string>> = {
  disabled: "SMS désactivés",
  free: "SMS inclus",
  subscription: "SMS via abonnement",
}

export const SMS_MODE_DESCRIPTIONS: Readonly<Record<SchoolSmsMode, string>> = {
  disabled: "Aucun SMS n’est envoyé (alertes, identifiants, relances). E-mail, notifications et portail parent restent actifs.",
  subscription: "Les alertes parents passent par un abonnement payant. IvoirEdu perçoit la commission négociée (0 % = pas de reversement).",
  free: "Les SMS sont envoyés sans abonnement parent. Aucun reversement.",
}

/** Nom commercial du plan : plan 1 = Basic, plan 2 = Medium, plan 3 = Premium (même numérotation que le serveur). */
export const SMS_MODE_PLAN_NAME: Readonly<Record<SchoolSmsMode, string>> = {
  disabled: "Basic",
  subscription: "Medium",
  free: "Premium",
}

/** « Plan Premium » */
export const planName = (mode: SchoolSmsMode): string => `Plan ${SMS_MODE_PLAN_NAME[mode]}`

/** « Plan Premium · SMS inclus » */
export const planLabel = (mode: SchoolSmsMode): string => `${planName(mode)} · ${SMS_MODE_LABELS[mode]}`

/** Équivalent mensuel affiché à titre indicatif (même arrondi que le serveur). */
export const monthlyEquivalentFcfa = (amountFcfa: number, cycle: SchoolBillingCycle): number =>
  Math.round(amountFcfa / BILLING_CYCLE_MONTHS[cycle])

export type SchoolPlan = {
  amountFcfa: number
  billingCycle: SchoolBillingCycle
  maxTeachers: number
  maxStaff: number
  smsMode: SchoolSmsMode
  commissionPct: number
  planNumber: 1 | 2 | 3
  periodMonths: number
  monthlyEquivalentFcfa: number
}

/** Corps de PUT /admin/schools/:tenantId/plan et du champ plan_config de la création. */
export type SchoolPlanPayload = {
  amount_fcfa: number
  billing_cycle: SchoolBillingCycle
  max_teachers: number
  max_staff: number
  sms_mode: SchoolSmsMode
  commission_pct?: number
}

export const SCHOOL_PLAN_LIMITS = {
  maxTeachers: 5000,
  maxStaff: 500,
  maxAmountFcfa: 100_000_000,
} as const
