import { describe, expect, it } from "vitest"

import {
  approveHoursImpact,
  approvePresenceImpact,
  isPermanentTeacher,
  sanctionToastDescription,
  showsMoneyImpact,
  teacherMessageHint,
  warnToastDescription,
} from "../validations.helpers"

describe("impact d'une décision d'heures selon le contrat", () => {
  it("un vacataire est payé à l'heure : on parle de salaire et de montant", () => {
    expect(isPermanentTeacher("vacataire")).toBe(false)
    expect(showsMoneyImpact("vacataire", 5000)).toBe(true)
    expect(showsMoneyImpact("vacataire", null)).toBe(false)
    expect(approveHoursImpact("vacataire", "M. Koné")).toMatch(/calcul du salaire de M\. Koné/)
    expect(approvePresenceImpact("vacataire")).toMatch(/salaire/)
    expect(warnToastDescription("vacataire", true)).toMatch(/salaire reflète/)
    expect(sanctionToastDescription("vacataire")).toMatch(/pas comptabilisé/)
  })

  it("un permanent a un salaire fixe : aucun montant, jamais de calcul de salaire", () => {
    expect(isPermanentTeacher("permanent")).toBe(true)
    expect(showsMoneyImpact("permanent", 5000)).toBe(false)
    const texts = [
      approveHoursImpact("permanent", "Mme Bah"),
      approvePresenceImpact("permanent"),
      warnToastDescription("permanent", true),
      warnToastDescription("permanent", false),
      sanctionToastDescription("permanent"),
      teacherMessageHint("permanent"),
    ]
    for (const text of texts) expect(text).not.toMatch(/calcul (du|de son) salaire|salaire reflète|recalculé/i)
    expect(approveHoursImpact("permanent", "Mme Bah")).toMatch(/salaire fixe ne change pas/)
    expect(approveHoursImpact("permanent", "Mme Bah")).toMatch(/assiduité/)
    expect(sanctionToastDescription("permanent")).toMatch(/assiduité/)
  })
})
