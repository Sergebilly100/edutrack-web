import axios, { AxiosError } from "axios"
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it, vi } from "vitest"

import { apiClient, beginLogout, endLogout } from "@/shared/api/client"

const unauthorizedAdapter: AxiosAdapter = (config: InternalAxiosRequestConfig) =>
  Promise.reject(
    new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, null, {
      status: 401,
      statusText: "Unauthorized",
      data: {},
      headers: {},
      config,
    })
  )

describe("logout vs refresh en vol", () => {
  afterEach(() => {
    endLogout()
    vi.restoreAllMocks()
  })

  it("se résout tout de suite quand aucun refresh n'est en cours", async () => {
    await expect(beginLogout()).resolves.toBeUndefined()
  })

  it("attend la fin du refresh en cours avant d'autoriser le logout", async () => {
    let resolveRefresh: (value: unknown) => void = () => undefined
    vi.spyOn(axios, "post").mockImplementation(
      () => new Promise((resolve) => { resolveRefresh = resolve })
    )

    // Une requête 401 déclenche un refresh (cookie tourné par le serveur).
    void apiClient.get("/students", { adapter: unauthorizedAdapter }).catch(() => undefined)
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1))

    let logoutMayStart = false
    const pending = beginLogout().then(() => { logoutMayStart = true })
    await Promise.resolve()
    expect(logoutMayStart).toBe(false)

    resolveRefresh({ data: { accessToken: "token" } })
    await pending
    expect(logoutMayStart).toBe(true)
  })

  it("refuse tout nouveau refresh pendant la déconnexion", async () => {
    const post = vi.spyOn(axios, "post")
    await beginLogout()

    await expect(apiClient.get("/students", { adapter: unauthorizedAdapter })).rejects.toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })
})
