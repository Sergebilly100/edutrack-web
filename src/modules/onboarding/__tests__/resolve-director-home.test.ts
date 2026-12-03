import { beforeEach, describe, expect, it, vi } from "vitest"

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: getMock } }))

import { resolveDirectorHomeRoute } from "../onboarding.api"

const server = (completed: boolean, schoolInfoConfirmed: boolean) => getMock.mockImplementation(async (url: string) => ({
  data: url === "/school/info" ? { id: "A", onboarding_completed: completed } : { schoolId: "A", schoolInfoConfirmed },
}))

describe("accueil du directeur à la connexion", () => {
  beforeEach(() => vi.clearAllMocks())

  it("étape 1 jamais validée : la présentation, même sans mot de passe à changer", async () => {
    server(false, false)
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/bienvenue")
  })

  it("étape 1 validée, sur cet appareil ou un autre : l’assistant", async () => {
    server(false, true)
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/onboarding")
  })

  it("configuration terminée : tableau de bord, sans lire les prérequis", async () => {
    server(true, false)
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/dashboard")
    expect(getMock).toHaveBeenCalledOnce()
  })

  it("serveur injoignable : l’assistant, qui propose de réessayer", async () => {
    getMock.mockRejectedValue(new Error("network"))
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/onboarding")
  })
})
