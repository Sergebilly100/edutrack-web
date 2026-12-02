import axios, { AxiosError } from "axios"
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it, vi } from "vitest"

import { apiClient } from "@/shared/api/client"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

const unauthorized: AxiosAdapter = (config: InternalAxiosRequestConfig) =>
  Promise.reject(new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, null, { status: 401, statusText: "", data: {}, headers: {}, config }))

const user: AuthUser = {
  id: "t1", name: "Awa", role: "teacher", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard",
}

describe("401 pendant que le refresh n’obtient pas de réponse", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ user: null })
  })

  it("garde la session et rend une erreur sans statut, rejouable par la file hors ligne", async () => {
    useAuthStore.setState({ user })
    vi.spyOn(axios, "post").mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"))
    const error = await apiClient.get("/students", { adapter: unauthorized }).catch((reason: unknown) => reason)
    expect((error as { status?: number }).status).toBeUndefined()
    expect(useAuthStore.getState().user?.id).toBe("t1")
  })
})
