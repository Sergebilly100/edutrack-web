import { renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { postMock, getMock, getMyPermissionsMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  getMock: vi.fn(),
  getMyPermissionsMock: vi.fn(),
}))

vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>()
  return { ...actual, default: { ...actual.default, post: postMock, get: getMock, isAxiosError: actual.default.isAxiosError } }
})
vi.mock("@/modules/auth/auth.api", () => ({ getMyPermissions: getMyPermissionsMock }))

import { useRestoreSession } from "@/shared/hooks/useRestoreSession"
import { useAuthStore } from "@/shared/store/auth.store"

const token = (payload: object) => `x.${btoa(JSON.stringify(payload))}.y`

// Audit F-T11-04 : /auth/me et /permissions/me partent ensemble après le refresh.
describe("useRestoreSession - appels en parallèle", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ isSessionRestored: false })
  })

  it("demande les permissions sans attendre la réponse de /auth/me", async () => {
    postMock.mockResolvedValue({ data: { accessToken: token({ sub: "u1", schemaName: "school_a", role: "director" }) } })
    let resolveMe: (value: unknown) => void = () => undefined
    getMock.mockReturnValue(new Promise((resolve) => { resolveMe = resolve }))
    getMyPermissionsMock.mockResolvedValue(["students.view"])

    renderHook(() => useRestoreSession())

    await waitFor(() => expect(getMock).toHaveBeenCalledWith("/auth/me", expect.anything()))
    expect(getMyPermissionsMock).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().isSessionRestored).toBe(false)

    resolveMe({ data: { user: { id: "u1", role: "director", name: "D", phone: null, email: null, profilePhotoUrl: null } } })
    await waitFor(() => expect(useAuthStore.getState().isSessionRestored).toBe(true))
    expect(useAuthStore.getState().permissions).toEqual(["students.view"])
  })
})
