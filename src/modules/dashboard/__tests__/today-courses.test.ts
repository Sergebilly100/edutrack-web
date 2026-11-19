import { describe, expect, it } from "vitest"

import type { DashboardCourseItem } from "@/modules/dashboard/dashboard.api"
import { selectTodayCourses } from "@/modules/dashboard/dashboard.helpers"
import { formatActionItemDate } from "@/modules/dashboard/dashboard-action-notifications"

const course = (id: string, startTime: string): DashboardCourseItem =>
  ({ id, startTime, endTime: "23:59:00" }) as DashboardCourseItem

const courses = [course("c-13", "13:00:00"), course("c-07", "07:00:00"), course("c-10", "10:00:00"), course("c-08", "08:00:00")]

describe("selectTodayCourses", () => {
  it("ne montre que les cours commencés, du plus ancien au plus récent", () => {
    const result = selectTodayCourses(courses, "2026-05-12", new Date("2026-05-12T10:00:00"), false)
    expect(result.visible.map((item) => item.id)).toEqual(["c-07", "c-08", "c-10"])
    expect(result.hiddenCount).toBe(1)
    expect(result.total).toBe(4)
  })

  it("« Afficher tout » donne toute la journée dans le même ordre", () => {
    const result = selectTodayCourses(courses, "2026-05-12", new Date("2026-05-12T10:00:00"), true)
    expect(result.visible.map((item) => item.id)).toEqual(["c-07", "c-08", "c-10", "c-13"])
    expect(result.hiddenCount).toBe(0)
  })

  it("avant le premier cours, rien n'est montré et tout est à venir", () => {
    const result = selectTodayCourses(courses, "2026-05-12", new Date("2026-05-12T06:00:00"), false)
    expect(result.visible).toEqual([])
    expect(result.hiddenCount).toBe(4)
  })

  it("garde visible un cours dont l'heure est illisible", () => {
    const result = selectTodayCourses([course("sans-heure", "")], "2026-05-12", new Date("2026-05-12T06:00:00"), false)
    expect(result.visible.map((item) => item.id)).toEqual(["sans-heure"])
  })
})

describe("formatActionItemDate", () => {
  it("met en forme un horodatage Postgres avec la date et l'heure (Abidjan)", () => {
    expect(formatActionItemDate("2026-11-19 10:23:45.123456+00")).toBe("19 nov. 2026 à 10:23")
  })

  it("renvoie vide quand la date est absente ou illisible", () => {
    expect(formatActionItemDate(null)).toBe("")
    expect(formatActionItemDate("pas une date")).toBe("")
  })
})
