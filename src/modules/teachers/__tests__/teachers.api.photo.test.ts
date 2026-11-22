import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: mocks.get } }))

import { getTeacherById, getTeachers } from "../teachers.api"

const row = (id: string, profile_photo_url: string | null) => ({
  id, name: `Prof ${id}`, first_name: "Prof", last_name: id, type: "permanent", username: `prof.${id}`, profile_photo_url,
})

describe("photo de profil des professeurs (API)", () => {
  beforeEach(() => mocks.get.mockReset())

  it("liste : mappe profile_photo_url, null quand le prof n'a pas de photo", async () => {
    mocks.get.mockResolvedValue({
      data: { data: [row("a", "data:image/jpeg;base64,AAAA"), row("b", null)], pagination: { page: 1, limit: 10, total: 2 } },
    })

    const result = await getTeachers()

    expect(result.data.map((teacher) => teacher.profilePhotoUrl)).toEqual(["data:image/jpeg;base64,AAAA", null])
  })

  it("détail : mappe profile_photo_url", async () => {
    mocks.get.mockResolvedValue({ data: row("a", "data:image/jpeg;base64,AAAA") })

    const teacher = await getTeacherById("a")

    expect(teacher.profilePhotoUrl).toBe("data:image/jpeg;base64,AAAA")
  })
})
