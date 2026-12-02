import { act, renderHook, waitFor } from "@testing-library/react"
import { AxiosError } from "axios"
import type { InternalAxiosRequestConfig } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { postMock, getMock, getMyPermissionsMock, expireMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  getMock: vi.fn(),
  getMyPermissionsMock: vi.fn(),
  expireMock: vi.fn(),
}))

vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>()
  return { ...actual, default: { ...actual.default, post: postMock, get: getMock, isAxiosError: actual.default.isAxiosError } }
})
vi.mock("@/shared/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/api/client")>()),
  redirectToSessionExpired: expireMock,
}))
vi.mock("@/modules/auth/auth.api", () => ({ getMyPermissions: getMyPermissionsMock }))

import { useBootStore } from "@/shared/boot/boot.store"
import { continueOffline } from "@/shared/boot/offline-session"
import { useRestoreSession } from "@/shared/hooks/useRestoreSession"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

const director: AuthUser = {
  id: "u1", name: "D", role: "director", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard",
}
const token = (payload: object) => `x.${btoa(JSON.stringify(payload))}.y`
const accessToken = token({ sub: "u1", schemaName: "school_a", role: "director" })
const config = {} as InternalAxiosRequestConfig
const noResponse = () => new AxiosError("Network Error", "ERR_NETWORK", config)
const refusal = (status: number) =>
  new AxiosError("refus", "ERR_BAD_REQUEST", config, null, { status, statusText: "", data: {}, headers: {}, config })

const saveSnapshot = () =>
  localStorage.setItem("edutrack-auth-snapshot-v1", JSON.stringify({ version: 1, savedAt: Date.now(), user: director, tenant: null, permissions: ["students.view"] }))

/** Refresh laissé en attente : le test décide quand et comment le serveur répond. */
const pendingRefresh = () => {
  let resolve: (value: unknown) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  postMock.mockReturnValue(new Promise((ok, ko) => { resolve = ok; reject = ko }))
  return { answer: () => resolve({ data: { accessToken } }), fail: (error: unknown) => reject(error) }
}

const restored = () => waitFor(() => expect(useAuthStore.getState().isSessionRestored).toBe(true))

describe("useRestoreSession - ouverture lente ou sans réseau", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useBootStore.getState().reset()
    useAuthStore.setState({ user: null, tenant: null, permissions: [], accessToken: null, isSessionRestored: false })
    getMock.mockResolvedValue({ data: { user: { id: "u1", role: "director", name: "D", phone: null, email: null, profilePhotoUrl: null } } })
    getMyPermissionsMock.mockResolvedValue(["students.view", "teachers.view"])
  })

  it("aucune réponse et aucune session mémorisée : le signale à l’écran d’ouverture", async () => {
    postMock.mockRejectedValue(noResponse())
    renderHook(() => useRestoreSession())
    await restored()
    expect(useBootStore.getState().noResponse).toBe(true)
    expect(useAuthStore.getState().user).toBeNull()
  })

  it("refus explicite du serveur : page de connexion habituelle", async () => {
    postMock.mockRejectedValue(refusal(401))
    renderHook(() => useRestoreSession())
    await restored()
    expect(useBootStore.getState().noResponse).toBe(false)
    expect(expireMock).not.toHaveBeenCalled()
  })

  it("continuer hors ligne puis réponse : une seule demande, jamais annulée, session confirmée", async () => {
    saveSnapshot()
    const refresh = pendingRefresh()
    renderHook(() => useRestoreSession())
    act(() => continueOffline())
    refresh.answer()
    await waitFor(() => expect(useAuthStore.getState().permissions).toEqual(["students.view", "teachers.view"]))
    expect(useAuthStore.getState().accessToken).toBe(accessToken)
    expect(postMock).toHaveBeenCalledTimes(1)
    expect(postMock.mock.calls[0]?.[2]).not.toHaveProperty("signal")
    expect(postMock.mock.calls[0]?.[2]).not.toHaveProperty("timeout")
  })

  it("continuer hors ligne puis 401 : déconnexion explicite", async () => {
    saveSnapshot()
    const refresh = pendingRefresh()
    renderHook(() => useRestoreSession())
    act(() => continueOffline())
    refresh.fail(refusal(401))
    await waitFor(() => expect(expireMock).toHaveBeenCalledTimes(1))
  })

  it("continuer hors ligne puis panne réseau : la session mémorisée reste ouverte", async () => {
    saveSnapshot()
    const refresh = pendingRefresh()
    renderHook(() => useRestoreSession())
    act(() => continueOffline())
    refresh.fail(noResponse())
    await waitFor(() => expect(useAuthStore.getState().user?.id).toBe("u1"))
    expect(expireMock).not.toHaveBeenCalled()
    expect(useBootStore.getState().noResponse).toBe(false)
  })

  it("déconnexion avant la réponse : la réponse tardive ne rétablit rien", async () => {
    saveSnapshot()
    const refresh = pendingRefresh()
    renderHook(() => useRestoreSession())
    act(() => continueOffline())
    act(() => useAuthStore.getState().logout({ keepOfflineQueue: true }))
    await act(async () => {
      refresh.answer()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(getMock).not.toHaveBeenCalled()
  })
})
