import { describe, expect, it } from "vitest"

import { formatRoomManualCode, normalizeRoomQrCodeInput } from "../roomQrCode"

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
