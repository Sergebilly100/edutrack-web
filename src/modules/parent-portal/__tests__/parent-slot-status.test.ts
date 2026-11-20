import { describe, expect, it } from "vitest"

import type { ParentSlotStatus } from "../parent.api"
import { isRecordedSlotStatus, parentSlotStatusMeta, resolveTodayStatus } from "../parent-slot-status"

describe("resolveTodayStatus", () => {
  it.each<[ParentSlotStatus[], ReturnType<typeof resolveTodayStatus>]>([
    [[], "empty"],
    [["upcoming", "upcoming"], "upcoming"],
    [["present", "absent", "upcoming"], "absent"],
    [["present", "excused"], "excused"],
    [["present", "present", "upcoming"], "clear"],
    // Un cours non assuré n'empêche pas « aucune absence » sur les cours avec appel.
    [["present", "not_held"], "clear"],
    // Tous les cours passés non assurés : jamais résumé comme une absence.
    [["not_held", "not_held", "upcoming"], "not_held"],
    [["present", "not_recorded"], "unknown"],
    [["not_recorded"], "unknown"],
    [["unknown"], "unknown"],
  ])("%j → %s", (statuses, expected) => {
    expect(resolveTodayStatus(statuses)).toBe(expected)
  })
})

describe("parentSlotStatusMeta", () => {
  it("ne présente jamais un cours non assuré ou sans appel comme une absence ou une présence", () => {
    for (const status of ["not_held", "not_recorded"] as const) {
      expect(parentSlotStatusMeta[status].label).not.toMatch(/absent|présent/i)
    }
    // Libellé court pour le mobile ; l'Aide du portail l'explique (« le professeur était absent »).
    expect(parentSlotStatusMeta.not_held.label).toBe("Non assuré")
    expect(parentSlotStatusMeta.not_recorded.label).toBe("Appel non fait")
    expect(parentSlotStatusMeta.excused.label).toBe("Absence justifiée")
  })

  it("seuls présent, absent et absence justifiée comptent comme appel fait", () => {
    expect((["present", "absent", "excused", "upcoming", "not_held", "not_recorded", "unknown"] as const).filter(isRecordedSlotStatus))
      .toEqual(["present", "absent", "excused"])
  })
})
