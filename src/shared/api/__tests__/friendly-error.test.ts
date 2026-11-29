import { describe, expect, it } from "vitest"

import { friendlyApiMessage } from "../friendly-error"

describe("friendlyApiMessage : jamais d'erreur technique brute à l'écran (T8)", () => {
  it("remplace « Validation error » par une phrase française", () => {
    const message = friendlyApiMessage("Validation error", undefined)
    expect(message).not.toMatch(/validation error/i)
    expect(message).toMatch(/vérifiez/i)
  })

  it("remplace aussi « Bad Request » et « Invalid request body »", () => {
    expect(friendlyApiMessage("Bad Request", undefined)).toMatch(/vérifiez/i)
    expect(friendlyApiMessage("Invalid request body", undefined)).toMatch(/vérifiez/i)
  })

  it("garde un message déjà écrit pour l'utilisateur", () => {
    expect(friendlyApiMessage("Trop de tentatives échouées. Réessayez plus tard.", undefined)).toBe(
      "Trop de tentatives échouées. Réessayez plus tard."
    )
  })

  it("remplace un message technique d'axios par une consigne de connexion", () => {
    expect(friendlyApiMessage(undefined, "Network Error")).toMatch(/connexion/i)
    expect(friendlyApiMessage(undefined, "timeout of 10000ms exceeded")).toMatch(/connexion/i)
  })

  it("retombe sur le message disponible quand rien d'autre n'est connu", () => {
    expect(friendlyApiMessage(undefined, "Request failed with status code 500")).toMatch(/réessayez/i)
  })
})

describe("friendlyApiMessage : messages anglais de l'API", () => {
  it("remplace un texte anglais selon le statut HTTP", () => {
    expect(friendlyApiMessage("Teacher already has a course at the same time", undefined, 409)).toMatch(/Actualisez/)
    expect(friendlyApiMessage("Invalid credentials", undefined, 401)).toMatch(/Identifiants incorrects/)
    expect(friendlyApiMessage("Request body is too large", undefined, 413)).toMatch(/trop volumineux/)
    expect(friendlyApiMessage("Internal error", undefined, 500)).toMatch(/Réessayez/)
  })

  it("conserve les messages français, même sans accent", () => {
    expect(friendlyApiMessage("Classe introuvable", undefined, 404)).toBe("Classe introuvable")
    expect(friendlyApiMessage("Mot de passe actuel incorrect", undefined, 400)).toBe("Mot de passe actuel incorrect")
  })
})
