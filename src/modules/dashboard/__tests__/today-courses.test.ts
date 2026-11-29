import { describe, expect, it } from "vitest"

import type { DashboardCourseItem } from "@/modules/dashboard/dashboard.api"
import { PROGRESSION_LEVELS_PREVIEW, selectProgressionLevels, selectTodayCourses } from "@/modules/dashboard/dashboard.helpers"
import { formatActionItemDate } from "@/modules/dashboard/dashboard-action-notifications"

const course = (id: string, startTime: string, endTime = "23:59:00"): DashboardCourseItem =>
  ({ id, startTime, endTime }) as DashboardCourseItem

// Journée type : un cours d'une heure à 7h, 8h, 10h, 12h, 14h et 16h (données volontairement désordonnées).
const courses = [
  course("c-16", "16:00:00", "17:00:00"),
  course("c-07", "07:00:00", "08:00:00"),
  course("c-12", "12:00:00", "13:00:00"),
  course("c-10", "10:00:00", "11:00:00"),
  course("c-14", "14:00:00", "15:00:00"),
  course("c-08", "08:00:00", "09:00:00"),
]
const at = (time: string) => new Date(`2026-05-12T${time}`)

describe("selectTodayCourses", () => {
  it("à 12h, montre l'extrait de 10h à 14h, sans les cours de 7h, 8h ni 16h", () => {
    const result = selectTodayCourses(courses, "2026-05-12", at("12:00:00"), false)
    expect(result.visible.map((item) => item.id)).toEqual(["c-10", "c-12", "c-14"])
    expect(result.hiddenCount).toBe(3)
    expect(result.total).toBe(6)
  })

  it("fait glisser l'extrait avec l'heure : les cours dépassés sortent, les suivants entrent", () => {
    expect(selectTodayCourses(courses, "2026-05-12", at("08:30:00"), false).visible.map((item) => item.id))
      .toEqual(["c-07", "c-08", "c-10"])
    expect(selectTodayCourses(courses, "2026-05-12", at("14:30:00"), false).visible.map((item) => item.id))
      .toEqual(["c-12", "c-14", "c-16"])
  })

  it("aux bornes : un cours fini pile 2 h avant sort, un cours débutant pile 2 h après entre", () => {
    const result = selectTodayCourses(courses, "2026-05-12", at("10:00:00"), false)
    // c-08 finit à 9h (> 8h) → visible ; c-07 finit à 8h (= borne) → masqué ; c-12 commence à 12h (= borne) → visible.
    expect(result.visible.map((item) => item.id)).toEqual(["c-08", "c-10", "c-12"])
  })

  it("garde un long cours commencé tôt tant qu'il n'est pas terminé depuis plus de 2 h", () => {
    const result = selectTodayCourses([course("long", "07:00:00", "11:00:00")], "2026-05-12", at("12:30:00"), false)
    expect(result.visible.map((item) => item.id)).toEqual(["long"])
  })

  it("« Afficher tout » donne toute la journée du plus ancien au plus récent", () => {
    const result = selectTodayCourses(courses, "2026-05-12", at("12:00:00"), true)
    expect(result.visible.map((item) => item.id)).toEqual(["c-07", "c-08", "c-10", "c-12", "c-14", "c-16"])
    expect(result.hiddenCount).toBe(0)
  })

  it("tôt le matin, rien n'est montré si aucun cours ne tombe dans l'extrait", () => {
    const result = selectTodayCourses(courses, "2026-05-12", at("04:00:00"), false)
    expect(result.visible).toEqual([])
    expect(result.hiddenCount).toBe(6)
  })

  it("garde visible un cours dont l'heure est illisible", () => {
    const result = selectTodayCourses([course("sans-heure", "")], "2026-05-12", at("06:00:00"), false)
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

describe("selectProgressionLevels", () => {
  const levels = Array.from({ length: 10 }, (_, index) => ({ id: index }))

  it("limite à l'aperçu par défaut et compte les niveaux masqués", () => {
    const result = selectProgressionLevels(levels, false)
    expect(result.visible).toHaveLength(PROGRESSION_LEVELS_PREVIEW)
    expect(result.visible[0]).toEqual({ id: 0 })
    expect(result.hiddenCount).toBe(6)
  })

  it("donne tous les niveaux avec showAll", () => {
    expect(selectProgressionLevels(levels, true)).toEqual({ visible: levels, hiddenCount: 0 })
  })

  it("n'a rien à masquer sous la limite", () => {
    expect(selectProgressionLevels(levels.slice(0, 3), false).hiddenCount).toBe(0)
  })
})
