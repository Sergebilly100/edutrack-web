import { describe, expect, it } from "vitest"

import {
  EMPTY_SCHOOL_PLAN_DRAFT,
  draftToSchoolPlanPayload,
  planToDraft,
  validateSchoolPlanDraft,
  type SchoolPlanDraft,
} from "../school-plan-draft"
import { monthlyEquivalentFcfa, planLabel } from "@/shared/lib/school-plan"

const valid: SchoolPlanDraft = {
  amountFcfa: "150000",
  billingCycle: "quarterly",
  maxTeachers: "40",
  maxStaff: "4",
  smsMode: "free",
  commissionPct: "",
}

describe("brouillon du plan de l'école", () => {
  it("un brouillon vide signale montant et quotas manquants", () => {
    expect(Object.keys(validateSchoolPlanDraft(EMPTY_SCHOOL_PLAN_DRAFT)).sort()).toEqual(["amountFcfa", "maxStaff", "maxTeachers"])
  })

  it("plans 1 et 2 : la commission n'est pas demandée ni envoyée", () => {
    expect(validateSchoolPlanDraft(valid)).toEqual({})
    expect(draftToSchoolPlanPayload({ ...valid, smsMode: "disabled", commissionPct: "30" })).toEqual({
      amount_fcfa: 150000, billing_cycle: "quarterly", max_teachers: 40, max_staff: 4, sms_mode: "disabled",
    })
  })

  it("plan Medium : commission obligatoire entre 0 et 100, virgule acceptée", () => {
    expect(validateSchoolPlanDraft({ ...valid, smsMode: "subscription" })).toHaveProperty("commissionPct")
    expect(validateSchoolPlanDraft({ ...valid, smsMode: "subscription", commissionPct: "101" })).toHaveProperty("commissionPct")
    expect(validateSchoolPlanDraft({ ...valid, smsMode: "subscription", commissionPct: "0" })).toEqual({})
    expect(draftToSchoolPlanPayload({ ...valid, smsMode: "subscription", commissionPct: "12,5" })).toMatchObject({
      sms_mode: "subscription", commission_pct: 12.5,
    })
  })

  it("quotas : entiers d'au moins 1 ; montant : entier positif ou nul", () => {
    expect(validateSchoolPlanDraft({ ...valid, maxTeachers: "0" })).toHaveProperty("maxTeachers")
    expect(validateSchoolPlanDraft({ ...valid, maxStaff: "2.5" })).toHaveProperty("maxStaff")
    expect(validateSchoolPlanDraft({ ...valid, amountFcfa: "-5" })).toHaveProperty("amountFcfa")
    expect(validateSchoolPlanDraft({ ...valid, amountFcfa: "0" })).toEqual({})
  })

  it("aller-retour plan → brouillon → envoi", () => {
    const draft = planToDraft({
      amountFcfa: 600000, billingCycle: "annual", maxTeachers: 25, maxStaff: 3, smsMode: "subscription",
      commissionPct: 20, planNumber: 3, periodMonths: 12, monthlyEquivalentFcfa: 50000,
    })
    expect(draftToSchoolPlanPayload(draft)).toEqual({
      amount_fcfa: 600000, billing_cycle: "annual", max_teachers: 25, max_staff: 3, sms_mode: "subscription", commission_pct: 20,
    })
  })

  it("libellés et équivalent mensuel (même arrondi que l'API)", () => {
    expect(planLabel("disabled")).toBe("Plan Basic · SMS désactivés")
    expect(planLabel("subscription")).toBe("Plan Medium · SMS via abonnement")
    expect(monthlyEquivalentFcfa(100000, "quarterly")).toBe(33333)
  })
})

describe("statut d'un SMS retenu par le plan", () => {
  it("affiche la raison au lieu d'un simple « Non envoyé »", async () => {
    const { smsStatusPresentation } = await import("@/modules/students/profile/components/NotificationsTab")
    expect(smsStatusPresentation("skipped_feature_disabled")).toEqual({
      tone: "neutral", label: "Non envoyé (SMS non inclus dans le plan)", failed: false, delivered: false,
    })
    expect(smsStatusPresentation("skipped_cap_reached").label).toBe("Non envoyé")
  })
})
