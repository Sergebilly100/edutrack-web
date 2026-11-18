import { describe, expect, it } from "vitest"

import type { DashboardStatsStudentAttendance } from "../dashboard.api"
import { describeStudentAttendance } from "../student-attendance-copy"

const stats = (overrides: Partial<DashboardStatsStudentAttendance>): DashboardStatsStudentAttendance => ({
  rate: null,
  present: 0,
  absent: 0,
  excused: 0,
  notMarked: 0,
  total: 0,
  courses: { total: 0, rollcallDone: 0, notHeld: 0, pending: 0 },
  ...overrides,
})

describe("describeStudentAttendance", () => {
  it("sans cours : pas de taux", () => {
    expect(describeStudentAttendance(stats({}))).toEqual({ value: "—", detail: "Aucun cours programmé aujourd’hui" })
  })

  it("aucun appel fait : « — » et jamais « 0% »", () => {
    const result = describeStudentAttendance(stats({ courses: { total: 4, rollcallDone: 0, notHeld: 0, pending: 4 } }))
    expect(result.value).toBe("—")
    expect(result.detail).toBe("Appel fait pour 0/4 cours")
  })

  it("tous les cours non assurés : dit que les professeurs sont absents, pas les élèves", () => {
    const result = describeStudentAttendance(stats({ courses: { total: 2, rollcallDone: 0, notHeld: 2, pending: 0 } }))
    expect(result.value).toBe("—")
    expect(result.detail).toBe("Aucun cours assuré aujourd’hui · 2 cours non assurés (professeur absent)")
  })

  it("taux mesuré avec absences justifiées et cours non assuré nommés à part", () => {
    const result = describeStudentAttendance(stats({
      rate: 90,
      present: 27,
      absent: 2,
      excused: 1,
      courses: { total: 5, rollcallDone: 3, notHeld: 1, pending: 1 },
    }))
    expect(result).toEqual({
      value: "90%",
      detail: "Appel fait pour 3/4 cours · 3 absences dont 1 justifiée · 1 cours non assuré (professeur absent)",
    })
  })
})
