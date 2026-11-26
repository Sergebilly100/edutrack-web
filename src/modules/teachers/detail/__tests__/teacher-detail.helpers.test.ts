import { describe, expect, it } from "vitest"

import { computeHoursBreakdown, describeHoursBreakdown, isoDayOfWeek, resolveWeekSlotState, salaryStatusTone, weekDayDates } from "../teacher-detail.helpers"

const row = (over: Partial<Parameters<typeof computeHoursBreakdown>[0][number]>) => ({
  date: "2026-11-02",
  startTime: "08:00",
  endTime: "09:00",
  attendanceStatus: "present",
  validationStatus: "not_required" as const,
  hoursPlanned: 1,
  hoursDone: 1,
  ...over,
})

const now = new Date("2026-11-10T12:00:00")

describe("computeHoursBreakdown", () => {
  it("répartit faites / absence / restantes quand la somme égale les heures prévues", () => {
    const rows = [
      row({ attendanceStatus: "present" }),
      row({ date: "2026-11-03", attendanceStatus: "absent", hoursDone: 0 }),
      row({ date: "2026-11-20", attendanceStatus: "not_marked", hoursDone: 0 }),
    ]
    const result = computeHoursBreakdown(rows, { hoursPlanned: 3, hoursDone: 1 }, now)
    expect(result).toMatchObject({ planned: 3, done: 1, absence: 1, remaining: 1, pending: 0, isConsistent: true })
  })

  it("isole les heures à valider ou en cours dans un 4e segment", () => {
    const rows = [
      row({ attendanceStatus: "present", validationStatus: "pending", hoursDone: 0 }),
      row({ date: "2026-11-03", attendanceStatus: "absent", hoursDone: 0 }),
    ]
    const result = computeHoursBreakdown(rows, { hoursPlanned: 2, hoursDone: 0 }, now)
    expect(result.pending).toBe(1)
    expect(result.isConsistent).toBe(true)
  })

  it("signale une répartition incohérente quand la somme dépasse les heures prévues", () => {
    const rows = [row({ attendanceStatus: "absent", hoursDone: 0 })]
    const result = computeHoursBreakdown(rows, { hoursPlanned: 1, hoursDone: 1 }, now)
    expect(result.isConsistent).toBe(false)
    expect(result.pending).toBe(0)
  })
})

describe("describeHoursBreakdown", () => {
  it("compose le libellé accessible", () => {
    const text = describeHoursBreakdown(
      { planned: 63, done: 0, absence: 18, remaining: 45, pending: 0, isConsistent: true },
      (hours) => `${hours} h`
    )
    expect(text).toBe("0 h faites, 18 h d'absence, 45 h restantes sur 63 h")
  })
})

describe("salaryStatusTone / isoDayOfWeek", () => {
  it("associe un ton au libellé du statut salaire", () => {
    expect(salaryStatusTone("Payé")).toBe("success")
    expect(salaryStatusTone("Litige")).toBe("danger")
    expect(salaryStatusTone("En attente")).toBe("warning")
    expect(salaryStatusTone("Rien à payer")).toBe("neutral")
  })

  it("renvoie 1 pour lundi et 7 pour dimanche", () => {
    expect(isoDayOfWeek("2026-11-09")).toBe(1)
    expect(isoDayOfWeek("2026-11-10")).toBe(2)
    expect(isoDayOfWeek("2026-11-15")).toBe(7)
  })
})

describe("resolveWeekSlotState", () => {
  const now = new Date(2026, 10, 10, 12, 0, 0)
  const slot = (over: Partial<Parameters<typeof resolveWeekSlotState>[0]>) => ({
    date: "2026-11-10", startTime: "08:00", endTime: "09:00", attendanceStatus: "not_marked", validationStatus: null, lateMinutes: null, ...over,
  })

  it("présent, avec le retard en précision", () => {
    expect(resolveWeekSlotState(slot({ attendanceStatus: "present", validationStatus: "not_required" }), now)).toMatchObject({ key: "present", label: "Présent", detail: null })
    expect(resolveWeekSlotState(slot({ attendanceStatus: "late", lateMinutes: 10 }), now)).toMatchObject({ key: "present", detail: "Retard 10 min" })
  })

  it("« à valider » prime sur présent", () => {
    expect(resolveWeekSlotState(slot({ attendanceStatus: "present", validationStatus: "pending" }), now)).toMatchObject({ key: "pending", label: "À valider", tone: "warning" })
  })

  it("absent explicite ou cours terminé sans pointage", () => {
    expect(resolveWeekSlotState(slot({ attendanceStatus: "absent" }), now)).toMatchObject({ key: "absent", label: "Absent", tone: "danger" })
    expect(resolveWeekSlotState(slot({ attendanceStatus: "not_marked" }), now).key).toBe("absent")
  })

  it("à venir avant le début, en cours jusqu'à la fin", () => {
    expect(resolveWeekSlotState(slot({ date: "2026-11-11" }), now)).toMatchObject({ key: "upcoming", label: "À venir", tone: "neutral" })
    expect(resolveWeekSlotState(slot({ startTime: "11:00", endTime: "13:00" }), now)).toMatchObject({ key: "ongoing", label: "En cours" })
  })
})

describe("weekDayDates", () => {
  it("renvoie les dates du lundi au vendredi depuis n'importe quel jour de la semaine", () => {
    const expected = { 1: "2026-11-09", 2: "2026-11-10", 3: "2026-11-11", 4: "2026-11-12", 5: "2026-11-13" }
    expect(weekDayDates("2026-11-10")).toEqual(expected)
    expect(weekDayDates("2026-11-15")).toEqual(expected)
  })

  it("traverse un changement de mois", () => {
    expect(weekDayDates("2026-12-02")).toEqual({ 1: "2026-11-30", 2: "2026-12-01", 3: "2026-12-02", 4: "2026-12-03", 5: "2026-12-04" })
  })
})
