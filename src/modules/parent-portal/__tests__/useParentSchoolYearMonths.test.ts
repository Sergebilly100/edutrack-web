import { describe, expect, it } from "vitest"

import { schoolYearMonths } from "../useParentSchoolYearMonths"

describe("mois proposés au parent", () => {
  it("borne la liste à l'année scolaire, sans mois futurs", () => {
    expect(schoolYearMonths("2026-09-01", "2027-07-31", "2026-12")).toEqual(["2026-12", "2026-11", "2026-10", "2026-09"])
  })

  it("s'arrête à la fin de l'année une fois celle-ci passée", () => {
    const months = schoolYearMonths("2026-09-01", "2027-07-31", "2027-08")
    expect(months[0]).toBe("2027-07")
    expect(months.at(-1)).toBe("2026-09")
    expect(months).toHaveLength(11)
  })

  it("propose les 6 derniers mois sans année connue", () => {
    expect(schoolYearMonths(null, null, "2026-12")).toEqual(["2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07"])
  })
})
