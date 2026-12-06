import { describe, expect, it } from "vitest"

import { isClassClosedInPeriod, isClassUnderCorrection, isPeriodSelectable, periodStateLabel } from "../period-state"

const closed = { isCompleted: true, isClosed: true, isCurrent: false, notesEntryOpen: false, conductReviewOpen: false, closedClassIds: ["c1"], correctionClassIds: [] }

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
    const base = { isCompleted: false, isCurrent: false, notesEntryOpen: false, conductReviewOpen: false }
    expect(periodStateLabel({ ...base, isCurrent: true, notesEntryOpen: true })).toBe(" · en cours")
    expect(periodStateLabel({ ...base, isCurrent: true, notesEntryOpen: true, conductReviewOpen: true })).toBe(" · en revue")
    expect(periodStateLabel(base)).toBe(" · à venir")
  })

  it("ne dit « en cours » que d’une période en cours selon le serveur", () => {
    const base = { isCompleted: false, isCurrent: false, notesEntryOpen: false, conductReviewOpen: false }
    // Échue sans clôture : encore révisable, mais plus en cours.
    expect(periodStateLabel({ ...base, notesEntryOpen: true })).toBe(" · à clôturer")
    expect(periodStateLabel({ ...base, schoolYearStatus: "closed" as const })).toBe(" · année clôturée")
  })

  it("grise seulement les périodes à venir", () => {
    const base = { isCompleted: false, isClosed: false, isCurrent: false, notesEntryOpen: false, conductReviewOpen: false }
    expect(isPeriodSelectable(base)).toBe(false)
    expect(isPeriodSelectable({ ...base, isCurrent: true, notesEntryOpen: true })).toBe(true)
    expect(isPeriodSelectable({ ...base, notesEntryOpen: true })).toBe(true)
    expect(isPeriodSelectable({ ...base, isClosed: true, isCompleted: true })).toBe(true)
    expect(isPeriodSelectable({ ...base, schoolYearStatus: "closed" as const })).toBe(true)
  })
})
