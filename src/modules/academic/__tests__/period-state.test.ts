import { describe, expect, it } from "vitest"

import { isClassClosedInPeriod, isClassUnderCorrection, periodStateLabel } from "../period-state"

const closed = { isCompleted: true, isClosed: true, notesEntryOpen: false, conductReviewOpen: false, closedClassIds: ["c1"], correctionClassIds: [] }

describe("état d’une période vu d’une classe", () => {
  it("verrouille la classe d’une période finalisée", () => {
    expect(isClassClosedInPeriod(closed, "c1")).toBe(true)
    expect(periodStateLabel(closed, "c1")).toBe(" · finalisée")
  })

  it("garde la période finalisée mais rouvre la classe dont les bulletins sont en correction", () => {
    const correcting = { ...closed, closedClassIds: [], correctionClassIds: ["c1"] }
    expect(isClassUnderCorrection(correcting, "c1")).toBe(true)
    expect(isClassClosedInPeriod(correcting, "c1")).toBe(false)
    expect(periodStateLabel(correcting, "c1")).toBe(" · en correction")
    // Une autre classe voit toujours la période finalisée, jamais « en cours ».
    expect(isClassClosedInPeriod(correcting, "c2")).toBe(true)
    expect(periodStateLabel(correcting, "c2")).toBe(" · finalisée")
  })

  it("garde les libellés habituels hors correction", () => {
    const base = { isCompleted: false, notesEntryOpen: false, conductReviewOpen: false }
    expect(periodStateLabel({ ...base, notesEntryOpen: true })).toBe(" · en cours")
    expect(periodStateLabel({ ...base, conductReviewOpen: true })).toBe(" · en revue")
    expect(periodStateLabel(base)).toBe(" · à venir")
  })
})
