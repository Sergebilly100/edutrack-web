import { describe, expect, it, vi } from "vitest"

const listStudents = vi.fn()
vi.mock("@/modules/students/students.api", () => ({ listStudents: (...args: unknown[]) => listStudents(...args) }))

import { listClassRoster } from "@/modules/academic/class-roster"

const student = (id: string) => ({ id, firstName: id, lastName: id })

describe("listClassRoster", () => {
  it("charge toutes les pages d’une classe de plus de 100 élèves", async () => {
    listStudents
      .mockResolvedValueOnce({ data: [student("a"), student("b")], pagination: { page: 1, limit: 100, total: 203, totalPages: 3 } })
      .mockResolvedValueOnce({ data: [student("c")], pagination: { page: 2, limit: 100, total: 203, totalPages: 3 } })
      .mockResolvedValueOnce({ data: [student("d")], pagination: { page: 3, limit: 100, total: 203, totalPages: 3 } })
    const roster = await listClassRoster("c1")
    expect(roster.data.map((item) => item.id)).toEqual(["a", "b", "c", "d"])
    expect(listStudents).toHaveBeenLastCalledWith({ classId: "c1", isActive: true, limit: 100, page: 3 })
  })
})
