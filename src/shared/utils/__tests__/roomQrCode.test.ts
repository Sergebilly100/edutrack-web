import { describe, expect, it, vi } from "vitest"

import { deriveRoomManualCode, formatRoomManualCode, isSameRoomScan, normalizeRoomQrCodeInput } from "../roomQrCode"

const TOKEN = "0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b"

describe("code de secours d'une salle", () => {
  it("s'affiche en deux blocs de 4 séparés par un tiret", () => {
    expect(formatRoomManualCode("K7M29QXP")).toBe("K7M2-9QXP")
    expect(formatRoomManualCode("k7m2-9qxp")).toBe("K7M2-9QXP")
  })

  it("accepte la saisie avec ou sans tiret, espaces et minuscules", () => {
    for (const typed of ["K7M2-9QXP", "k7m2 9qxp", " K7M29QXP "]) expect(normalizeRoomQrCodeInput(typed)).toBe("K7M29QXP")
  })

  it("accepte par tolérance le jeton complet ou un lien qui le contient", () => {
    expect(normalizeRoomQrCodeInput(TOKEN)).toBe(TOKEN)
    expect(normalizeRoomQrCodeInput(`https://app.example/scan?token=${TOKEN}`)).toBe(TOKEN)
  })

  it("accepte le jeton UUID des salles issues d’une reprise, tirets conservés", () => {
    const uuid = "3f2b8c1e-9a4d-4e6f-b1c2-7d8e9f0a1b2c"
    expect(normalizeRoomQrCodeInput(` ${uuid.toUpperCase()} `)).toBe(uuid)
    expect(normalizeRoomQrCodeInput(`https://app.example/scan?token=${uuid}`)).toBe(uuid)
  })

  it("refuse un code trop court, trop long ou avec des caractères ambigus (0, O, 1, I, L)", () => {
    for (const typed of ["", "K7M2", "K7M29QXPA", "K7M2-9QX0", "K7M2-9QXI", "z".repeat(64)]) expect(normalizeRoomQrCodeInput(typed)).toBeNull()
  })
})

describe("même salle au début et à la fin du cours", () => {
  // Valeurs calculées par deriveRoomManualCode de l'API : le calcul doit rester identique des deux côtés.
  it("calcule le même code de secours que le serveur", async () => {
    expect(await deriveRoomManualCode("room-qr-token-e2e")).toBe("CZSG85WQ")
    expect(await deriveRoomManualCode("a".repeat(64))).toBe("3H4PGRBH")
    expect(await deriveRoomManualCode("3f2504e0-4f89-11d3-9a0c-0305e82c3301")).toBe("E3CGA8PC")
  })

  it("reconnaît la salle quand le début est au code de secours et la fin à la caméra, ou l'inverse", async () => {
    const token = "a".repeat(64)
    expect(await isSameRoomScan("3H4P-GRBH", token)).toBe(true)
    expect(await isSameRoomScan(token, "3h4p grbh")).toBe(true)
    expect(await isSameRoomScan(token, token)).toBe(true)
  })

  it("refuse une autre salle, quelle que soit la forme du scan", async () => {
    expect(await isSameRoomScan("3H4P-GRBH", "b".repeat(64))).toBe(false)
    expect(await isSameRoomScan("a".repeat(64), "CZSG-85WQ")).toBe(false)
  })

  it("laisse le serveur trancher quand l'appareil ne peut pas calculer (HTTP hors localhost)", async () => {
    vi.spyOn(globalThis.crypto, "subtle", "get").mockReturnValue(undefined as unknown as SubtleCrypto)
    try {
      expect(await isSameRoomScan("3H4P-GRBH", "a".repeat(64))).toBeNull()
    } finally {
      vi.restoreAllMocks()
    }
  })
})
