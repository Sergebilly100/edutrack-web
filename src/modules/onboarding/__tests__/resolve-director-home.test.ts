import { beforeEach, describe, expect, it, vi } from "vitest"

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: getMock } }))

import { resolveDirectorHomeRoute } from "../onboarding.api"
import { markIntroSeen } from "../onboarding.progress"

describe("accueil du directeur à la connexion", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    getMock.mockResolvedValue({ data: { id: "A", onboarding_completed: false } })
  })

  it("présente l’école neuve même sans mot de passe à changer, puis ouvre l’assistant", async () => {
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/bienvenue")
    markIntroSeen("A")
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/onboarding")
  })

  it("configuration terminée : tableau de bord", async () => {
    getMock.mockResolvedValue({ data: { id: "A", onboarding_completed: true } })
    await expect(resolveDirectorHomeRoute()).resolves.toBe("/dashboard")
  })
})
