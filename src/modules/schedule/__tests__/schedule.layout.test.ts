import { describe, expect, it } from "vitest"

import type { ScheduleRow } from "../schedule.api"
import {
  buildCellCluster,
  CLUSTER_THRESHOLD,
  computeSlotBox,
  computeSlotLayouts,
  toGridHourRange,
  formatClusterTitle,
  splitDayByDensity,
} from "../schedule.layout"

const slot = (id: string, start: string, end: string, day = 1): ScheduleRow =>
  ({
    id,
    dayOfWeek: day,
    subject: "Maths",
    timeSlot: { id: `ts-${id}`, label: `${start}`, startTime: start, endTime: end, sortOrder: 0 },
  }) as ScheduleRow

const many = (count: number, start = "07:30", end = "08:30") =>
  Array.from({ length: count }, (_, i) => slot(`s${i}`, start, end))

describe("splitDayByDensity", () => {
  it("garde les cours un par un jusqu'au seuil", () => {
    const { singles, clusters, layouts } = splitDayByDensity(many(CLUSTER_THRESHOLD))
    expect(clusters).toHaveLength(0)
    expect(singles).toHaveLength(CLUSTER_THRESHOLD)
    expect(layouts.get("s0")?.columnCount).toBe(CLUSTER_THRESHOLD)
  })

  it("regroupe 20 cours simultanés en une seule carte sur la plage réelle", () => {
    const { singles, clusters } = splitDayByDensity(many(20))
    expect(singles).toHaveLength(0)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]).toMatchObject({ dayOfWeek: 1, startMinutes: 450, endMinutes: 510 })
    expect(clusters[0]?.slotIds).toHaveLength(20)
  })

  it("laisse les cours isolés hors du regroupement", () => {
    const { singles, clusters } = splitDayByDensity([...many(5), slot("seul", "10:00", "11:00")])
    expect(clusters).toHaveLength(1)
    expect(singles.map((s) => s.id)).toEqual(["seul"])
  })

  it("compte les cours réellement simultanés, pas la longueur de la chaîne", () => {
    const chain = [slot("a", "07:00", "08:00"), slot("b", "07:30", "08:30"), slot("c", "08:15", "09:15"), slot("d", "09:00", "10:00")]
    const { clusters, singles } = splitDayByDensity(chain)
    expect(clusters).toHaveLength(0)
    expect(singles).toHaveLength(4)
  })

  it("garde les mêmes dispositions que computeSlotLayouts sous le seuil", () => {
    const slots = [slot("a", "07:00", "08:00"), slot("b", "07:30", "08:30")]
    expect(splitDayByDensity(slots).layouts).toEqual(computeSlotLayouts(slots))
  })
})

describe("buildCellCluster", () => {
  it("ne regroupe pas jusqu'au seuil", () => {
    expect(buildCellCluster(many(CLUSTER_THRESHOLD))).toBeNull()
    expect(buildCellCluster([])).toBeNull()
  })

  it("regroupe au-delà du seuil", () => {
    const cluster = buildCellCluster(many(CLUSTER_THRESHOLD + 1))
    expect(cluster?.slotIds).toHaveLength(CLUSTER_THRESHOLD + 1)
  })
})

describe("formatClusterTitle", () => {
  it("affiche le jour et la plage horaire", () => {
    const cluster = splitDayByDensity(many(5)).clusters[0]!
    expect(formatClusterTitle(cluster)).toBe("Lundi · 07:30 – 08:30")
  })
})

describe("toGridHourRange", () => {
  it("garde 07h–18h par défaut", () => {
    expect(toGridHourRange([])).toEqual({ startHour: 7, endHour: 18 })
    expect(toGridHourRange([slot("a", "08:00", "09:00")])).toEqual({ startHour: 7, endHour: 18 })
  })

  it("s'élargit pour un cours hors de la plage", () => {
    expect(toGridHourRange([slot("a", "06:15", "19:30")])).toEqual({ startHour: 6, endHour: 20 })
  })
})

describe("computeSlotBox", () => {
  it("place un cours seul sur toute la largeur, calé sur l'horaire", () => {
    const box = computeSlotBox(slot("a", "07:30", "08:30"), undefined, 7 * 60, 64)
    expect(box).toMatchObject({ top: 32, height: 64 })
    expect(box.left).toBe("calc(0% + 1px)")
    expect(box.right).toBe("calc(100% + 1px)".replace("100%", "0%"))
  })

  it("répartit deux cours simultanés en deux sous-colonnes", () => {
    const layouts = computeSlotLayouts([slot("a", "07:00", "08:00"), slot("b", "07:00", "08:00")])
    expect(computeSlotBox(slot("a", "07:00", "08:00"), layouts.get("a"), 420, 64).right).toBe("calc(50% + 2px)")
    expect(computeSlotBox(slot("b", "07:00", "08:00"), layouts.get("b"), 420, 64).left).toBe("calc(50% + 2px)")
  })
})
