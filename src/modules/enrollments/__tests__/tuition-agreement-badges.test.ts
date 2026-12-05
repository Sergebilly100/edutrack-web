import { describe, expect, it } from "vitest"

import { tariffBeforeAgreement, tuitionAgreementBadges } from "../cash-payment.helpers"

const none = { planTuitionAmount: 100000, discountAmount: null, overrideTotalAmount: null, scheduleInstallmentCount: null }
const plain = (labels: string[]) => labels.map((label) => label.replace(/\s/g, " "))

describe("accords affichés en caisse", () => {
  it("n’affiche rien sans accord", () => {
    expect(tuitionAgreementBadges(null)).toEqual([])
    expect(tuitionAgreementBadges(undefined)).toEqual([])
    expect(tuitionAgreementBadges(none)).toEqual([])
    expect(tariffBeforeAgreement(none, 100000)).toBeNull()
  })

  it("nomme la remise et l’échéancier négocié, et rappelle le tarif du niveau", () => {
    const agreement = { ...none, discountAmount: 50000, scheduleInstallmentCount: 5 }
    expect(plain(tuitionAgreementBadges(agreement))).toEqual(["Remise : −50 000 FCFA", "Échéancier négocié : 5 versements"])
    expect(tariffBeforeAgreement(agreement, 50000)).toBe(100000)
  })

  it("distingue le montant personnalisé, y compris à zéro", () => {
    expect(tuitionAgreementBadges({ ...none, overrideTotalAmount: 0 })).toEqual(["Montant personnalisé accordé"])
    expect(tuitionAgreementBadges({ ...none, scheduleInstallmentCount: 1 })).toEqual(["Échéancier négocié : 1 versement"])
  })
})
