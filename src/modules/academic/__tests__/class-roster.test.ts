import { describe, expect, it, vi } from "vitest"

const listStudents = vi.fn()
vi.mock("@/modules/students/students.api", () => ({ listStudents: (...args: unknown[]) => listStudents(...args) }))

import { classRosterQueryKey, listClassRoster } from "@/modules/academic/class-roster"

const student = (id: string) => ({ id, firstName: id, lastName: id })

describe("listClassRoster", () => {
  it("charge toutes les pages d’une classe de plus de 100 élèves", async () => {
    listStudents
      .mockResolvedValueOnce({ data: [student("a"), student("b")], pagination: { page: 1, limit: 100, total: 203, totalPages: 3 } })
      .mockResolvedValueOnce({ data: [student("c")], pagination: { page: 2, limit: 100, total: 203, totalPages: 3 } })
      .mockResolvedValueOnce({ data: [student("d")], pagination: { page: 3, limit: 100, total: 203, totalPages: 3 } })
    const roster = await listClassRoster("c1", "")
    expect(roster.data.map((item) => item.id)).toEqual(["a", "b", "c", "d"])
    expect(listStudents).toHaveBeenLastCalledWith({ classId: "c1", isActive: true, limit: 100, page: 3 })
  })

  it("demande le tri par nom pour les vues qui l’activent", async () => {
    listStudents.mockResolvedValueOnce({ data: [student("a")], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } })

    await listClassRoster("c1", "p1", true)

    expect(listStudents).toHaveBeenCalledWith({ classId: "c1", gradingPeriodId: "p1", isActive: true, limit: 100, page: 1, sortByName: true })
  })

  it("utilise une clé de cache par période et par tri", () => {
    expect(classRosterQueryKey("c1", "p1", true)).toEqual(["students-list", "c1", "p1", "name-asc"])
    expect(classRosterQueryKey("c1", "p2")).toEqual(["students-list", "c1", "p2"])
  })
})
