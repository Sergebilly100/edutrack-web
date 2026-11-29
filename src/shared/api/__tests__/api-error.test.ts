import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios"
import { describe, expect, it } from "vitest"

import { ApiError, apiErrorCode, apiErrorStatus, userMessageOf } from "@/shared/api/api-error"
import { apiClient } from "@/shared/api/client"

const config = { headers: {} } as InternalAxiosRequestConfig
const axiosFailure = (status: number, data: unknown) =>
  new AxiosError("Request failed", "ERR_BAD_REQUEST", config, null, { status, statusText: "", headers: {}, config, data })

/** Erreur telle que la reçoivent les écrans : rejetée par l'intercepteur d'apiClient. */
const throughApiClient = (status: number, data: unknown) =>
  apiClient.get("/probe", { adapter: async () => { throw axiosFailure(status, data) } }).catch((error: unknown) => error)

describe("erreurs d'API lues par les écrans", () => {
  it("garde le message français du serveur, le statut et le code malgré l'enveloppe ApiError", async () => {
    const error = await throughApiClient(409, { error: "Séance déjà rédigée", code: "ALREADY_WRITTEN" })
    expect(error).toBeInstanceOf(ApiError)
    expect(axios.isAxiosError(error)).toBe(false)
    expect(userMessageOf(error, "Défaut")).toBe("Séance déjà rédigée")
    expect(apiErrorStatus(error)).toBe(409)
    expect(apiErrorCode(error)).toBe("ALREADY_WRITTEN")
  })

  it("remplace un message anglais du serveur par une phrase française selon le statut", async () => {
    expect(userMessageOf(await throughApiClient(404, { error: "Tenant not found" }), "Défaut")).toMatch(/introuvable/)
    expect(userMessageOf(await throughApiClient(403, { error: "Permission required" }), "Défaut")).toMatch(/autorisation/)
    expect(userMessageOf(await throughApiClient(500, { error: "Internal error", code: "INTERNAL" }), "Défaut")).toMatch(/Réessayez/)
    expect(userMessageOf(await throughApiClient(429, { error: "Rate limit exceeded, retry in 1 minute" }), "Défaut")).toMatch(/Trop de tentatives/)
  })

  it("lit aussi une erreur axios brute (hors apiClient)", () => {
    expect(userMessageOf(axiosFailure(400, { error: "Classe introuvable" }), "Défaut")).toBe("Classe introuvable")
    expect(apiErrorStatus(axiosFailure(404, {}))).toBe(404)
  })

  it("n'affiche jamais une erreur JavaScript brute (cas « crypto.randomUUID is not a function »)", () => {
    expect(userMessageOf(new TypeError("crypto.randomUUID is not a function"), "Rouvrez le dossier.")).toBe("Rouvrez le dossier.")
    expect(userMessageOf(new DOMException("The operation is insecure.", "SecurityError"), "Réessayez.")).toBe("Réessayez.")
    expect(userMessageOf(new TypeError("x"))).toBeUndefined()
  })

  it("garde le message d'une erreur levée volontairement par l'application", () => {
    expect(userMessageOf(new Error("Contexte d’inscription indisponible."), "Défaut")).toBe("Contexte d’inscription indisponible.")
  })
})
