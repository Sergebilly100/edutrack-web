import {
  SCHOOL_PLAN_LIMITS,
  type SchoolBillingCycle,
  type SchoolPlan,
  type SchoolPlanPayload,
  type SchoolSmsMode,
} from "@/shared/lib/school-plan"

/** Saisie du plan, en texte pour laisser l'utilisateur effacer un champ pendant la frappe. */
export type SchoolPlanDraft = {
  amountFcfa: string
  billingCycle: SchoolBillingCycle
  maxTeachers: string
  maxStaff: string
  smsMode: SchoolSmsMode
  commissionPct: string
}

export type SchoolPlanDraftErrors = Partial<Record<"amountFcfa" | "maxTeachers" | "maxStaff" | "commissionPct", string>>

/** Commission proposée par défaut au passage en plan Medium (modifiable : la négociation reste libre). */
export const DEFAULT_SUBSCRIPTION_COMMISSION_PCT = "70"

export const EMPTY_SCHOOL_PLAN_DRAFT: SchoolPlanDraft = {
  amountFcfa: "",
  billingCycle: "monthly",
  maxTeachers: "",
  maxStaff: "",
  smsMode: "free",
  commissionPct: "",
}

export const planToDraft = (plan: SchoolPlan): SchoolPlanDraft => ({
  amountFcfa: String(plan.amountFcfa),
  billingCycle: plan.billingCycle,
  maxTeachers: String(plan.maxTeachers),
  maxStaff: String(plan.maxStaff),
  smsMode: plan.smsMode,
  commissionPct: String(plan.commissionPct),
})

export const integerIn = (raw: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(raw.trim())) return null
  const value = Number(raw)
  return value >= min && value <= max ? value : null
}

/** Mêmes règles que le serveur (schoolPlanConfigSchema) : saisie refusée avant l'envoi. */
export const validateSchoolPlanDraft = (draft: SchoolPlanDraft): SchoolPlanDraftErrors => {
  const errors: SchoolPlanDraftErrors = {}
  if (integerIn(draft.amountFcfa, 0, SCHOOL_PLAN_LIMITS.maxAmountFcfa) === null) {
    errors.amountFcfa = "Montant en FCFA, nombre entier (0 si offert)"
  }
  if (integerIn(draft.maxTeachers, 1, SCHOOL_PLAN_LIMITS.maxTeachers) === null) {
    errors.maxTeachers = `Entre 1 et ${SCHOOL_PLAN_LIMITS.maxTeachers}`
  }
  if (integerIn(draft.maxStaff, 1, SCHOOL_PLAN_LIMITS.maxStaff) === null) {
    errors.maxStaff = `Entre 1 et ${SCHOOL_PLAN_LIMITS.maxStaff}`
  }
  if (draft.smsMode === "subscription") {
    const commission = Number(draft.commissionPct.replace(",", "."))
    if (draft.commissionPct.trim() === "" || !Number.isFinite(commission) || commission < 0 || commission > 100) {
      errors.commissionPct = "Commission entre 0 et 100 %"
    }
  }
  return errors
}

export const draftToSchoolPlanPayload = (draft: SchoolPlanDraft): SchoolPlanPayload => ({
  amount_fcfa: Number(draft.amountFcfa),
  billing_cycle: draft.billingCycle,
  max_teachers: Number(draft.maxTeachers),
  max_staff: Number(draft.maxStaff),
  sms_mode: draft.smsMode,
  ...(draft.smsMode === "subscription" ? { commission_pct: Number(draft.commissionPct.replace(",", ".")) } : {}),
})
